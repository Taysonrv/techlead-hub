import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { filterKnownProblemsToScope } from "./KnownProblemScopeService";

const ignore = new Set([
  "da",
  "de",
  "do",
  "das",
  "dos",
  "em",
  "no",
  "na",
  "com",
  "para",
  "um",
  "uma",
  "ao",
  "por",
  "que",
]);
export function problemTerms(query: string) {
  const tokens =
    query
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? [];
  return [...new Set(tokens.filter((t) => !ignore.has(t) && (t.length > 1 || /^\d$/.test(t))))].slice(0, 10);
}

type Summary = {
  id: number;
  title: string;
  client: string | null;
  movideskTicket: string | null;
  azureWorkItem: string | null;
  status: string;
  severity: string;
  version: string | null;
  pinned: boolean;
  pending: boolean;
};
type Options = {
  query: string;
  status?: string;
  severity?: string;
  view?: string;
  client?: string;
  clientScope?: string;
  tickets?: number[];
  tasks?: number[];
  target?: number;
  limit?: number;
};

export async function findProblems(options: Options) {
  const terms = problemTerms(options.query);
  if (options.query && !terms.length) return [];
  const where: Prisma.Sql[] = [Prisma.sql`kp.archived=FALSE`];
  if (options.status) where.push(Prisma.sql`kp.status=${options.status}`);
  if (options.severity) where.push(Prisma.sql`kp.severity=${options.severity}`);
  if (options.view === "active" || options.view === "critical") where.push(Prisma.sql`kp.status<>'RESOLVIDO'`);
  if (options.view === "critical") where.push(Prisma.sql`kp.severity='CRITICA'`);
  if (options.view === "pinned") where.push(Prisma.sql`kp.pinned`);
  if (options.view === "pending")
    where.push(Prisma.sql`kp."sourceTaskId" IS NOT NULL AND kp."reviewedAt" IS NULL`);
  if (options.view === "reviewed")
    where.push(Prisma.sql`(kp."sourceTaskId" IS NULL OR kp."reviewedAt" IS NOT NULL)`);
  if (options.client && options.clientScope === "predominant")
    where.push(Prisma.sql`lower(kp.client)=lower(${options.client})`);
  if (options.client && options.clientScope === "others")
    where.push(Prisma.sql`lower(kp.client)<>lower(${options.client})`);
  const normalized = Prisma.sql`translate(lower(concat_ws(' ',kp.title,kp.symptom,kp.service,kp.client,kp.cause,
    kp.solution,kp.workaround,kp."technicalSolution",kp.tags,kp.version,kp.id,kp."movideskTicket",kp."azureWorkItem")),
    'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')`;
  const direct = Prisma.sql`(kp.id::text=${options.query} OR kp."azureWorkItem"=${options.query} OR kp."movideskTicket"=${options.query})`;
  const linked = Prisma.sql`(kp."movideskTicket"=ANY(${(options.tickets ?? []).map(String)}::text[])
    OR kp."azureWorkItem"=ANY(${(options.tasks ?? []).map(String)}::text[]))`;
  if (terms.length)
    where.push(Prisma.sql`(${linked} OR ${normalized} LIKE ALL(${terms.map((t) => "%" + t + "%")}::text[]))`);
  const rank = terms.length
    ? Prisma.sql`COALESCE(${direct},false) DESC,COALESCE(${linked},false) DESC,
    (translate(lower(kp.title),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') LIKE ALL(${terms.map((t) => "%" + t + "%")}::text[])) DESC,`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<Summary[]>`
    SELECT kp.id,kp.title,kp.client,kp."movideskTicket",kp."azureWorkItem",kp.severity,kp.status,kp.pinned,kp.version,
      (kp."sourceTaskId" IS NOT NULL AND kp."reviewedAt" IS NULL) AS pending
    FROM "KnownProblem" kp WHERE ${Prisma.join(where, " AND ")}
    ORDER BY (kp.id=${options.target ?? 0}) DESC,${rank} kp.pinned DESC, pending ASC,
      (kp.status<>'RESOLVIDO') DESC,
      CASE kp.severity WHEN 'CRITICA' THEN 4 WHEN 'ALTA' THEN 3 WHEN 'MEDIA' THEN 2 ELSE 1 END DESC,
      kp."updatedAt" DESC,kp.id DESC`;
  const allowed: Summary[] = [];
  const size = options.limit ? 50 : 2000;
  for (let i = 0; i < rows.length; i += size) {
    allowed.push(...(await filterKnownProblemsToScope(rows.slice(i, i + size))));
    if (options.limit && allowed.length >= options.limit) break;
  }
  return allowed.slice(0, options.limit);
}

export function problemResult(item: Summary) {
  const labels: Record<string, string> = {
    ATIVO: "Ativo",
    INVESTIGANDO: "Em investigação",
    CORRECAO_ANDAMENTO: "Em correção",
    RESOLVIDO: "Resolvido",
  };
  return {
    id: "problem-" + item.id,
    type: "Problema conhecido",
    title: "#" + item.id + " · " + item.title,
    subtitle: [
      item.pending ? "A revisar" : null,
      item.pending && item.status === "RESOLVIDO" ? "Tarefa concluída" : labels[item.status],
      item.client,
      item.azureWorkItem && "Tarefa #" + item.azureWorkItem,
      item.movideskTicket && "Ticket #" + item.movideskTicket,
      item.version,
    ]
      .filter(Boolean)
      .join(" · "),
    path: "/problemas-conhecidos?problem=" + item.id,
  };
}

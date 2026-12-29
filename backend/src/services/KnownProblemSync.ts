import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { resolveProductionClient, scopedAzureWhere, scopedTicketWhere } from "../domain/OperationalScope";
import { qualityTaskActive, qualityTaskCompleted } from "../domain/OperationalQualityEvidence";
import { normalizeOperationalText } from "../domain/OperationalLifecycleRules";
import { dataProtectionService } from "./DataProtectionService";

const fields = {
  id: true,
  title: true,
  state: true,
  client: true,
  workItemType: true,
  criticality: true,
  module: true,
  process: true,
  description: true,
  technicalSolution: true,
  workaround: true,
  tags: true,
  movideskTicket: true,
  registeredVersion: true,
  deliveredVersion: true,
  azureCreatedAt: true,
  azureChangedAt: true,
  updatedAt: true,
} satisfies Prisma.AzureWorkItemSelect;
type WorkItem = Prisma.AzureWorkItemGetPayload<{ select: typeof fields }>;
type Ticket = { movideskId: number; subject: string; client: string | null; taskNumber: number | null };

function plain(value: string | null, length: number) {
  if (!value) return null;
  const text = value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  // Não replicar blocos de credenciais ou dados brutos de integração no quadro compartilhado.
  if (/\b(senha|password|authorization|token|secret)\s*[:=]/i.test(text)) return null;
  try {
    dataProtectionService.assertNoSecrets(text);
  } catch {
    return null;
  }
  return dataProtectionService.normalizeText(text, length) || null;
}

export function taskPublication(task: WorkItem, ticket?: Ticket) {
  const closed = qualityTaskCompleted(task.state);
  if (!closed && !qualityTaskActive(task.state)) return null;
  const client = resolveProductionClient(task.client);
  if (!client) return null;
  const title = plain(task.title, 220) || task.workItemType + " #" + task.id;
  const linked = ticket && resolveProductionClient(ticket.client) === client ? ticket : null;
  const subject = plain(linked?.subject ?? null, 500);
  const description = plain(task.description, 1200);
  const symptom =
    [description, subject && subject !== title && !description?.includes(subject) ? subject : null]
      .filter(Boolean)
      .join(" · ") || title;
  const technical = plain(task.technicalSolution, 8000);
  const severity = normalizeOperationalText(task.criticality);
  const correction = normalizeOperationalText(task.workItemType).includes("correc");
  return {
    id: task.id,
    client,
    title,
    kind: task.workItemType,
    symptom,
    service: [plain(task.module, 230), plain(task.process, 260)].filter(Boolean).join(" › ") || null,
    ticket: linked ? String(linked.movideskId) : null,
    solution: technical ?? "",
    workaround: plain(task.workaround, 8000),
    version: plain(task.deliveredVersion, 120) || plain(task.registeredVersion, 120),
    tags: plain(task.tags, 800),
    severity: /critic|critical/.test(severity)
      ? "CRITICA"
      : /alta|high/.test(severity)
        ? "ALTA"
        : /baixa|low/.test(severity)
          ? "BAIXA"
          : "MEDIA",
    status: closed ? "RESOLVIDO" : correction ? "CORRECAO_ANDAMENTO" : "INVESTIGANDO",
    created: task.azureCreatedAt ?? task.updatedAt,
    changed: task.azureChangedAt ?? task.updatedAt,
    synced: task.updatedAt,
  };
}

const batchSize = 200;
export async function syncKnownProblems(runId?: number) {
  let cursor = 0,
    written = 0;
  for (;;) {
    const tasks = await prisma.azureWorkItem.findMany({
      where: scopedAzureWhere({ id: { gt: cursor }, ...(runId !== undefined ? { syncRunId: runId } : {}) }),
      select: { id: true, state: true, updatedAt: true, client: true, movideskTicket: true },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    if (!tasks.length) break;
    cursor = tasks[tasks.length - 1]!.id;
    const ids = tasks.map((t) => t.id);
    const refs = tasks.flatMap((t) => (t.movideskTicket ? [t.movideskTicket] : []));
    const tickets = await prisma.ticket.findMany({
      where: scopedTicketWhere({
        isDeleted: false,
        OR: [{ movideskId: { in: refs } }, { taskNumber: { in: ids } }],
      }),
      select: { movideskId: true, client: true, subject: true, taskNumber: true },
      orderBy: { movideskId: "desc" },
    });
    const byId = new Map(tickets.map((t) => [t.movideskId, t]));
    // Evitar transferir descrições extensas e consumir IDs em toda inicialização do Hub.
    const existing = await prisma.$queryRaw<
      { id: number; locked: boolean; synced: Date; ticket: string | null }[]
    >`
      SELECT "sourceTaskId" AS id, "reviewedAt" IS NOT NULL AS locked, "sourceUpdatedAt" AS synced,
        "movideskTicket" AS ticket FROM "KnownProblem" WHERE "sourceTaskId"=ANY(${ids}::int[])`;
    const previous = new Map(existing.map((row) => [row.id, row]));
    const links = new Map<number, Ticket>();
    const changed: number[] = [];
    const inactive: { id: number; synced: Date }[] = [];
    for (const task of tasks) {
      const old = previous.get(task.id);
      if (old?.locked || (old && old.synced > task.updatedAt)) continue;
      if (!qualityTaskActive(task.state) && !qualityTaskCompleted(task.state)) {
        if (old && old.synced < task.updatedAt) inactive.push({ id: task.id, synced: task.updatedAt });
        continue;
      }
      const client = resolveProductionClient(task.client);
      const ticket = task.movideskTicket
        ? byId.get(task.movideskTicket)
        : tickets.find((t) => t.taskNumber === task.id && resolveProductionClient(t.client) === client);
      if (ticket && resolveProductionClient(ticket.client) === client) links.set(task.id, ticket);
      const reference = links.get(task.id)?.movideskId;
      if (
        old &&
        old.synced.getTime() === task.updatedAt.getTime() &&
        old.ticket === (reference ? String(reference) : null)
      )
        continue;
      changed.push(task.id);
    }
    if (inactive.length)
      written += await prisma.$executeRaw`
      UPDATE "KnownProblem" p SET "archived"=TRUE, "sourceUpdatedAt"=a.synced
      FROM jsonb_to_recordset(${JSON.stringify(inactive)}::jsonb) AS a(id int,synced timestamp)
      WHERE p."sourceTaskId"=a.id AND p."reviewedAt" IS NULL AND p."sourceUpdatedAt"<a.synced`;
    const details = changed.length
      ? await prisma.azureWorkItem.findMany({
          where: scopedAzureWhere({ id: { in: changed } }),
          select: fields,
        })
      : [];
    const publications = details.flatMap((task) => {
      const row = taskPublication(task, links.get(task.id));
      return row ? [row] : [];
    });
    if (publications.length)
      written += await prisma.$executeRaw`
      INSERT INTO "KnownProblem" AS kp
        ("sourceTaskId","sourceUpdatedAt","azureWorkItem","azureWorkItemType","movideskTicket","client","title","symptom",
         "service","solution","technicalSolution","workaround","version","tags","severity","status","createdAt","updatedAt")
      SELECT p.id,p.synced,p.id::text,p.kind,p.ticket,p.client,p.title,p.symptom,p.service,p.solution,
        NULLIF(p.solution,''),p.workaround,p.version,p.tags,p.severity,p.status,p.created,p.changed
      FROM jsonb_to_recordset(${JSON.stringify(publications)}::jsonb) AS p(
        id int,synced timestamp,kind text,ticket text,client text,title text,symptom text,service text,solution text,
        workaround text,version text,tags text,severity text,status text,created timestamp,changed timestamp)
      WHERE NOT EXISTS (
        SELECT 1 FROM "KnownProblem" old WHERE old."sourceTaskId" IS NULL AND (
          old."azureWorkItem"=p.id::text OR (old."azureWorkItem" IS NULL AND old."movideskTicket"=p.ticket)
        )
      )
      ON CONFLICT ("sourceTaskId") DO UPDATE SET
        "sourceUpdatedAt"=EXCLUDED."sourceUpdatedAt","archived"=FALSE,"azureWorkItemType"=EXCLUDED."azureWorkItemType",
        "movideskTicket"=EXCLUDED."movideskTicket","client"=EXCLUDED."client","title"=EXCLUDED."title",
        "symptom"=EXCLUDED."symptom","service"=EXCLUDED."service","solution"=EXCLUDED."solution",
        "technicalSolution"=EXCLUDED."technicalSolution","workaround"=EXCLUDED."workaround","version"=EXCLUDED."version",
        "tags"=EXCLUDED."tags","severity"=EXCLUDED."severity","status"=EXCLUDED."status","updatedAt"=EXCLUDED."updatedAt"
      WHERE kp."reviewedAt" IS NULL AND (kp."sourceUpdatedAt"<EXCLUDED."sourceUpdatedAt" OR
        (kp."sourceUpdatedAt"=EXCLUDED."sourceUpdatedAt" AND kp."movideskTicket" IS DISTINCT FROM EXCLUDED."movideskTicket"))`;
    if (tasks.length < batchSize) break;
  }
  return written;
}

// Uma carga compartilhada por processo. Reconciliar também vínculos recebidos depois pelo Movidesk.
let backfill: Promise<void> | undefined;
let nextRefresh = 0;
export function prepareKnownProblems() {
  if (Date.now() < nextRefresh) return Promise.resolve();
  return (backfill ??= syncKnownProblems()
    .then(() => {
      nextRefresh = Date.now() + 30 * 60_000;
    })
    .catch((error) => {
      console.warn("[known-problems] Carga histórica pendente.", error instanceof Error ? error.name : "erro");
    })
    .finally(() => {
      backfill = undefined;
    }));
}

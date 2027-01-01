import type { Ticket, MovideskStatusHistory } from "@prisma/client";
import { SUPPORT_ANALYSTS, supportCustomers, supportCustomer } from "./OperationalScope";
import { backlogSpans, canceled, day, isReopening, norm, resolutionDate, supportMetrics, terminal, waiting } from "./SupportMetrics";
export { day, localTime, norm } from "./SupportMetrics";
import { productivityHolidays } from "./ProductivityRules";

const dayMs = 86400000;
const configured = (name: string, defaults: readonly string[]) =>
  process.env[name]
    ?.split(";")
    .map((x) => x.trim())
    .filter(Boolean) ?? defaults;
export function parameters() {
  const customers = supportCustomers();
  const agents = new Map(configured("INDICATORS_MEMBERS", SUPPORT_ANALYSTS).map((name) => [norm(name), name]));
  return { customers, agents };
}
export function holidays(year: number) {
  const result = productivityHolidays();
  for (let y = 2024; y <= year; y++) {
    for (const d of ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"])
      result.add(y + "-" + d);
    // Good Friday, from Gregorian Easter.
    const a = y % 19,
      b = Math.floor(y / 100),
      c = y % 100,
      h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    result.add(new Date(Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) - 1)).toISOString().slice(0, 10));
  }
  return result;
}
export type Entry = Pick<
  MovideskStatusHistory,
  "changedDate" | "status" | "justification" | "changedByName" | "changedById" | "rawData"
>;
type Source = Pick<
  Ticket,
  | "movideskId"
  | "ownerTeam"
  | "owner"
  | "status"
  | "baseStatus"
  | "justification"
  | "createdDate"
  | "closedDate"
  | "resolvedDate"
  | "slaSolutionDueDate"
  | "slaRealResponseDate"
  | "slaResponseDueDate"
  | "slaResponseTimeMinutes"
  | "slaSolutionTimeMinutes"
  | "category"
  | "subject"
  | "ticketType"
  | "isDeleted"
  | "client"
  | "urgency"
  | "serviceFirstLevel"
  | "serviceSecondLevel"
  | "serviceThirdLevel"
>;
export function scope(
  t: Pick<Source, "client" | "createdDate" | "ticketType" | "ownerTeam" | "owner" | "isDeleted" | "movideskId">,
  config: ReturnType<typeof parameters>,
) {
  return supportCustomer(t, config.customers);
}
function teamName(team: string | null) {
  const s = norm(team);
  if (!s.startsWith("SUPORTE SIMER")) return "Outra equipe";
  if (s.includes("COORDENACAO")) return "Coordenação";
  if (/BDS|BANCO DE DADOS/.test(s)) return "BDS";
  const level = s.match(/N[123]/)?.[0];
  return level ? (s.includes("LEGISLA") ? "Legislação " : "") + level : team || "Outra equipe";
}
const generic = new Set([
  "SIMER",
  "ATENDIMENTO AO CLIENTE",
  "SIAGRI WEB",
  "SERVICOS ALIARE",
  "SIAGRI AGRIBUSINESS",
  "SIAGRI ESSENCIAL WEB",
]);
const pauses = [...waiting, "AGENDAMENTO", "TERCEIROS (EXTERNO)", "SERVICO"];
function hours(start: number, end: number, bug: boolean, excluded: Set<string>) {
  let ms = 0;
  for (let d = Math.floor((start - 10800000) / dayMs) * dayMs; d + 10800000 < end; d += dayMs) {
    const dt = new Date(d),
      w = dt.getUTCDay();
    if (!w || (bug && w === 6) || excluded.has(dt.toISOString().slice(0, 10))) continue;
    const close = d + 3600000 * (w === 6 ? 15 : bug ? 21 : 21.5);
    ms += Math.max(0, Math.min(close, end) - Math.max(d + 11 * 3600000, start));
  }
  return ms / 3600000;
}
export const isClosed = (s: string) => ["FECHADO", "CLOSED"].includes(s);
export function statusAuthor(e: Pick<Entry, "rawData" | "changedById" | "changedByName">) {
  const person = (e.rawData as { changedBy?: { profileType?: number } } | null)?.changedBy;
  if (!person && !e.changedById && !e.changedByName) return "sistema";
  const profile = Number(person?.profileType);
  return profile === 2 ? "cliente" : profile === 1 || profile === 3 ? "equipe" : "desconhecido";
}
export function prepare(
  t: Source,
  events: Entry[],
  position: Date,
  excluded: Set<string>,
  customer: string | null,
) {
  const ticket = String(t.movideskId),
    bug = norm(t.category) === "BUG";
  const services = [t.serviceFirstLevel, t.serviceSecondLevel, t.serviceThirdLevel].filter(
    (v) => !!v && !generic.has(norm(v)),
  );
  const status = norm(t.baseStatus || t.status);
  const done = resolutionDate(t);
  const metrics = supportMetrics(t);
  const solution = metrics.solution === "within" || metrics.solution === "outside";
  const response = metrics.response === "within" || metrics.response === "outside";
  const timeline = events
    .filter((e): e is Entry & { changedDate: Date } => !!e.changedDate && e.changedDate <= position)
    .sort((a, b) => +a.changedDate - +b.changedDate);
  const reopened: string[] = [];
  let closedBy = ["RESOLVIDO", "RESOLVED"].includes(status) ? "aguardando" : "desconhecido",
    prior = "",
    used = 0,
    breach = "";
  const contract = t.slaSolutionTimeMinutes == null ? undefined : t.slaSolutionTimeMinutes / 60;
  const until = done ?? position;
  for (const [i, e] of timeline.entries()) {
    const s = norm(e.status),
      j = norm(e.justification);
    const next = timeline[i + 1]?.changedDate;
    if (isClosed(s) && isClosed(status)) closedBy = statusAuthor(e);
    if (isReopening(prior, s)) {
      const who = statusAuthor(e);
      reopened.push(day(e.changedDate) + ":" + (who === "equipe" ? "agente" : who));
    }
    prior = s;
    if (terminal(s) || canceled(s)) continue;
    if (
      !solution ||
      e.changedDate >= until ||
      (s === "AGUARDANDO" && pauses.includes(j)) ||
      (s === "PAUSADO" && j === "REABERTO")
    )
      continue;
    used += hours(+e.changedDate, Math.min(+(next ?? until), +until), bug, excluded);
    if (!breach && contract != null && used >= contract)
      breach =
        ["NOVO", "EM ANDAMENTO", "PAUSADO"].includes(s) || j === "ATRIBUIDO"
          ? "Suporte"
          : /DESENVOLVIMENTO|ANALISE DE VIABILIDADE|PRODUTO|NEGOCIOS|ENTREGA.*VERSAO/.test(j)
            ? "Núcleo Simer"
            : "Não identificado";
  }
  const final = terminal(status) || canceled(status);
  const incomplete = !timeline.length || final !== !!(terminal(prior) || canceled(prior));
  const spans = backlogSpans(timeline, final, position).map(span => ({ ticket, ...span }));
  const measured = solution && !incomplete;
  const row = {
    ticket,
    assunto: t.subject,
    conta_indicador: !!customer,
    cliente: customer ?? (t.ticketType === 1 ? "Interno" : "Outro cliente"),
    equipe: teamName(t.ownerTeam),
    responsavel: t.owner?.trim() || "Sem responsável",
    categoria: t.category || "Sem categoria",
    urgencia: t.urgency || "—",
    status: t.status,
    justificativa: t.justification || "",
    modulo: services[0] || "Sem módulo informado",
    servico: services.at(-1) || "Sem serviço informado",
    aberto_em: day(t.createdDate),
    resolvido_em: done ? day(done) : "",
    fechado_em: t.closedDate ? day(t.closedDate) : "",
    sla_solucao: solution ? (metrics.solution === "within" ? "no prazo" : "vencido") : "",
    sla_resposta: response ? (metrics.response === "within" ? "no prazo" : "fora") : "",
    sla_h: contract,
    usado_h: measured ? used : undefined,
    atraso_h: measured && contract != null ? used - contract : undefined,
    venceu_com: measured && done! > t.slaSolutionDueDate! ? breach : "",
    prazo_resp_h: t.slaResponseTimeMinutes == null ? undefined : t.slaResponseTimeMinutes / 60,
    resposta_h: response ? hours(+t.createdDate, +t.slaRealResponseDate!, bug, excluded) : undefined,
    fechado_por: done ? closedBy : "",
    reaberturas: reopened.join(";"),
  };
  return { row, spans, incomplete };
}

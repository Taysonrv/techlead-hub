import type { Allocation } from "./goLive";
export type Project = {
  client: string; lead: number | null; consultants: number[]; start: string; forecast: string;
  live: string; stage: string; progress: number | null; blocker: string; notes: string;
};
export type Config = { revision: string; teams: string[]; projects: Project[]; schedule?: Allocation[] };
export type Member = { id: number; name: string; movideskOwnerName: string | null };
type RecordBase = { id: number; client: string; owner: string | null; created: string; phase: string };
export type Ticket = RecordBase & {
  sourceClient?: string | null; subject: string; squad: string | null; status: string; category: string | null; urgency: string | null;
  team: boolean; currentTeam: boolean; support: boolean; development: boolean; critical: boolean;
  open: boolean; solved: boolean; completed: string | null; hours: number | null; sla: string;
  due: string | null; overdue: boolean; paused: boolean; missing: string[]; participants: number[];
  assigned: number[]; tasks: number[]; taskNumber: number | null;
};
export type Task = RecordBase & {
  title: string; type: string; state: string; version: string | null; blocked: boolean; active: boolean; linked: number[];
};
export type Data = { config: Config; users: Member[]; tickets: Ticket[]; tasks: Task[]; today: string; asOf: string; production: boolean };
export const formatDate = (day?: string | null) => day ? day.split("-").reverse().join("/") : "—";
export const short = (client: string) => client.includes("COOPERATIVA AGROPECUARIA COMAG") ? "COMAG" : client.split(" - ")[0];
export const norm = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export const shared = (t: Ticket) => t.team && (t.support || t.development);
export const openSupport = (t: Ticket) => t.open && t.support;
export const openDev = (t: Ticket) => t.open && t.development;
export const scopes = ["Carteira", "Equipe", "Compartilhados", "Minha operação"];
export const groups: Record<string, (t: Ticket) => boolean> = {
  "Todos": () => true, "Em aberto": t => t.open, "Críticos": t => t.critical, "Vencidos": t => t.overdue,
  "Com o Suporte": openSupport, "Com Desenvolvimento": openDev, "Resolvidos": t => t.solved,
  "Dados incompletos": t => !!t.missing.length, "SLA fora do prazo": t => t.sla === "outside",
};
export type Filter = { client: string; person: number; scope: string; phase: string; from: string; to: string };
export function selectPortfolio(data: Data, f: Filter, user: number) {
  const projects = data.config.projects.filter(p => (!f.client || f.client === p.client) &&
    (!f.person || p.consultants.includes(f.person) || p.lead === f.person) && (f.phase !== "production" || !!p.live));
  const clients = new Set(projects.map(p => p.client));
  const visible = (row: RecordBase) => clients.has(row.client) && row.phase === f.phase;
  const matching = data.tickets.filter(t => visible(t) && (!f.person || t.participants.includes(f.person))
    && (f.scope === "Minha operação" ? t.assigned.includes(user) : f.scope === "Equipe" ? t.team
      : f.scope === "Compartilhados" ? shared(t) : true));
  const inside = (date: string | null) => !!date && date >= f.from && date <= f.to;
  const tickets = matching.filter(t => t.open || inside(t.created) || inside(t.completed));
  const opened = matching.filter(t => inside(t.created));
  const solved = matching.filter(t => inside(t.completed));
  const backlog = tickets.filter(t => t.open);
  const ids = new Set(tickets.map(t => t.id));
  const tasks = data.tasks.filter(t => visible(t) && (t.linked.some(id => ids.has(id))
    || (f.scope === "Carteira" && !f.person && (t.active || inside(t.created)))));
  const summaries = projects.map(p => {
    const rows = backlog.filter(t => t.client === p.client);
    const pending = tasks.filter(t => t.client === p.client && t.active);
    const late = !p.live && !!p.forecast && p.forecast < data.today;
    const reasons = [p.blocker && "Impedimento", late && "Previsão vencida", rows.some(t => t.critical) && "Crítico",
      rows.some(t => t.overdue) && "Prazo vencido", pending.some(t => t.blocked) && "Task bloqueada"].filter(Boolean);
    return { p, rows, pending, reasons, atRisk: !p.live && !!reasons.length };
  });
  return { summaries, tickets, opened, solved, backlog, tasks };
}
export function results(rows: Ticket[]) {
  const measured = rows.filter(t => t.sla === "within" || t.sla === "outside");
  const within = measured.filter(t => t.sla === "within").length;
  const timed = rows.flatMap(t => t.hours === null ? [] : [t.hours]);
  const percent = measured.length ? 100 * within / measured.length : null;
  return {
    percent,
    sla: percent !== null ? percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "—",
    coverage: `${within} no prazo de ${measured.length} medidos`,
    average: timed.length ? (timed.reduce((sum, n) => sum + n, 0) / timed.length).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " h" : "—",
    timed: timed.length,
  };
}
export function months(from: string, to: string, opened: Ticket[], solved: Ticket[]) {
  const rows = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7) && rows.length < 120; ) {
    const done = solved.filter(t => t.completed?.startsWith(month));
    rows.push({ month, opened: opened.filter(t => t.created.startsWith(month)).length, solved: done.length, ...results(done) });
    const date = new Date(month + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() + 1);
    month = date.toISOString().slice(0, 7);
  }
  return rows;
}
export function csv(rows: unknown[][]) {
  return "\uFEFF" + rows.map(row => row.map(value => {
    const text = String(value ?? "").replace(/"/g, '""');
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : "") + text + '"';
  }).join(";")).join("\r\n");
}

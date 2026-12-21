import type { Monitoring } from "./monitoring";
import type { Allocation } from "./goLive";
export type Project = {
  consultantNames?: string[];
  pending?: boolean; productionOnly?: boolean;
  client: string; lead: number | null; consultants: number[]; start: string; forecast: string;
  live: string; stage: string; progress: number | null; blocker: string; notes: string;
};
export type RosterEntry = { name: string; email: string; owner: string; client: string; goLive: boolean };
export type Config = { recipientId?: number | null; roster?: RosterEntry[]; revision: string; teams: string[]; projects: Project[]; schedule?: Allocation[] };
export type Member = { assignable?: boolean; rosterProjects?: string[]; id: number; name: string; movideskOwnerName: string | null };
type RecordBase = { id: number; client: string; owner: string | null; created: string; phase: string };
export type TaskLink = {
  created?: string; completed?: string | null;
  id: number; source: "Movidesk" | "Azure DevOps"; type: string | null; state: string | null;
  version: string | null; owner: string | null; changed: string | null; blocked: boolean; active: boolean; done: boolean;
};
export type Ticket = RecordBase & {
  baseStatus?:string|null;
  creators?: number[]; createdBy?: string|null;
  lastMovement?: string; department?: string | null; reopened?: string | null;
  adjustment: "Adequação" | "Melhoria" | "A classificar" | null; taskLinks: TaskLink[]; taskType: string | null;
  sourceClient?: string | null; subject: string; squad: string | null; status: string; category: string | null; urgency: string | null;
  team: boolean; currentTeam: boolean; support: boolean; development: boolean; critical: boolean;
  open: boolean; solved: boolean; completed: string | null; hours: number | null; sla: string;
  due: string | null; overdue: boolean; paused: boolean; missing: string[]; participants: number[];
  assigned: number[]; tasks: number[]; taskNumber: number | null;
};
export type Task = RecordBase & {
  completed: string | null;
  viaTicket?: number; title: string; type: string; state: string; version: string | null; blocked: boolean; active: boolean; linked: number[];
};
export type Recipient = {id:number; name:string; email:string|null; lead:boolean; version:string};
export type Data = { receivesAlerts?: boolean; monitoring?: Monitoring; recipients: Recipient[]; productionProjects?: Project[]; config: Config; users: Member[]; tickets: Ticket[]; tasks: Task[]; today: string; asOf: string; production: boolean };
export const formatDate = (day?: string | null) => day ? day.split("-").reverse().join("/") : "—";
export const short = (client: string) => client.includes("COOPERATIVA AGROPECUARIA COMAG") ? "COMAG" : client.split(" - ")[0];
export const norm = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export const shared = (t: Ticket) => t.team && (t.support || t.development);
export const openSupport = (t: Ticket) => t.open && t.support;
export const openDev = (t: Ticket) => t.open && t.development;
export const scopes = ["Carteira", "Equipe", "Compartilhados", "Minha operação"];
export const backlogLabel=(t:Ticket)=>t.baseStatus==="New"?"Novos":t.baseStatus==="Stopped"?"Parados":t.baseStatus==="InAttendance"?"Em atendimento":"Outros";
export const groups: Record<string, (t: Ticket) => boolean> = {
  "Todos": () => true, "Abertos no período": () => true, "Com tempo medido": t => t.hours !== null, "Em aberto": t => t.open, "Críticos": t => t.critical, "Vencidos": t => t.overdue,
  "Novos": t=>t.open&&backlogLabel(t)==="Novos", "Parados":t=>t.open&&backlogLabel(t)==="Parados",
  "Em atendimento":t=>t.open&&backlogLabel(t)==="Em atendimento","Outros":t=>t.open&&backlogLabel(t)==="Outros",
  "Com o Suporte": openSupport, "Com Desenvolvimento": openDev, "Resolvidos": t => t.solved,
  "Dados incompletos": t => !!t.missing.length, "SLA fora do prazo": t => t.sla === "outside",
};
export type Filter = { includePrevious?:boolean; creator?: number; client: string; person: number; scope: string; phase: string; from: string; to: string };
export const includesPerson = (p: Project, person: Member) =>
  p.consultants.includes(person.id) || p.lead === person.id || !!person.rosterProjects?.includes(p.client);
export function projectOptions(data: Data, phase: string) {
  return phase === "production" ? data.config.projects.filter(p => !!p.live).concat(data.productionProjects ?? []) : data.config.projects;
}
export function selectPortfolio(data: Data, f: Filter, user: number) {
  const person = data.users?.find(u => u.id === f.person) ?? { id: f.person, name: "", movideskOwnerName: null };
  const projects = projectOptions(data, f.phase).filter(p => (f.client ? f.client === p.client : !p.pending) &&
    (!f.person || includesPerson(p, person)));
  const clients = new Set(projects.map(p => p.client));
  const visible = (row: RecordBase) => clients.has(row.client) && row.phase === f.phase;
  const matching = data.tickets.filter(t => visible(t) && (!f.creator || t.creators?.includes(f.creator)) && (!f.person || t.participants.includes(f.person))
    && (f.scope === "Minha operação" ? t.assigned.includes(user) : f.scope === "Equipe" ? t.team
      : f.scope === "Compartilhados" ? shared(t) : true));
  const inside = (date: string | null) => !!date && date >= f.from && date <= f.to;
  const previous = (created:string)=>!!f.includePrevious && !!created && created<f.from;
  const tickets = matching.filter(t => inside(t.created) || (previous(t.created) && (t.open || inside(t.completed))));
  const opened = matching.filter(t => inside(t.created));
  const solved = matching.filter(t => inside(t.completed));
  const backlog = tickets.filter(t => t.open);
  const matchingIds=new Set(matching.map(t=>t.id));
  const ids = new Set(tickets.map(t => t.id));
  const adjustments = matching.filter(t => t.adjustment && (ids.has(t.id) || (previous(t.created) && t.development)));
  // Uma linha por projeto e ID. Vínculos compartilhados mostram só o andamento autorizado.
  const authorized = new Map<string,Task>();
  const taskKey = (client: string,id: number) => JSON.stringify([client,id]);
  for (const task of data.tasks) {
    const movement=inside(task.created) || inside(task.completed) || (previous(task.created) && task.active);
    if (visible(task) && movement && (task.linked.some(id=>matchingIds.has(id)) ||
      (f.scope === "Carteira" && !f.person && !f.creator)))
      authorized.set(taskKey(task.client,task.id), task);
  }
  for (const t of matching) for (const link of t.taskLinks ?? []) {
    if (link.source !== "Azure DevOps" || (!inside(link.created ?? null) && !inside(link.completed ?? null) && !(previous(link.created || "") && link.active))) continue;
    const key = taskKey(t.client,link.id);
    const prior = authorized.get(key);
    if (prior) {
      if (prior.viaTicket && !prior.linked.includes(t.id)) prior.linked.push(t.id);
      continue;
    }
    authorized.set(key, { id: link.id, client: t.client, phase: t.phase, viaTicket: t.id, linked: [t.id],
      title: "Andamento pelo ticket #" + t.id, owner: link.owner, state: link.state || "Sem status",
      active: link.active, blocked: link.blocked, version: link.version, type: link.type || "Sem tipo",
      created: link.created || "", completed: link.completed ?? null });
  }
  const tasks = [...authorized.values()];
  const summaries = projects.map(p => {
    const rows = backlog.filter(t => t.client === p.client);
    const pending = tasks.filter(t => t.client === p.client && t.active);
    const late = !p.productionOnly && !p.live && !!p.forecast && p.forecast < data.today;
    const reasons = [p.blocker && "Impedimento", late && "Previsão vencida", rows.some(t => t.critical) && "Crítico",
      rows.some(t => t.overdue) && "Prazo vencido", pending.some(t => t.blocked) && "Task bloqueada"].filter(Boolean);
    return { p, rows, pending, reasons, atRisk: !p.productionOnly && !p.live && !!reasons.length };
  });
  // Inclui vínculos autorizados cujo ticket já foi fechado antes do período.
  const linkedCorrections = matching.flatMap(ticket => (ticket.taskLinks ?? []).flatMap(link =>
    link.source === "Azure DevOps" && link.created && norm(link.type ?? "") === "correcao clientes" &&
    (inside(link.created) || inside(link.completed ?? null)) ? [{
      id: link.id, created: link.created, completed: link.completed, state: link.state || "",
    }] : []));
  return { summaries, tickets, opened, solved, backlog, tasks, adjustments, linkedCorrections, matching };
}
export function results(rows: Ticket[]) {
  const measured = rows.filter(t => t.sla === "within" || t.sla === "outside");
  const within = measured.filter(t => t.sla === "within").length;
  const timed = rows.flatMap(t => t.hours === null ? [] : [t.hours]);
  const percent = measured.length ? 100 * within / measured.length : null;
  return {
    percent,
    sla: percent !== null ? percent.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%" : "—",
    coverage: measured.length ? `${within} de ${measured.length} no prazo` : "Sem medição no período",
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
export function csv(rows: unknown[][], separator = ";") {
  return "\uFEFF" + rows.map(row => row.map(value => {
    const text = String(value ?? "").replace(/"/g, '""');
    return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : "") + text + '"';
  }).join(separator)).join("\r\n");
}

export const taskFilters: Record<string, (t: Ticket) => boolean> = {
  "Todas": () => true,
  "Sem tarefa": t => !t.taskLinks.length,
  "Com tarefa": t => !!t.taskLinks.length,
  "Em andamento": t => t.taskLinks.some(l => l.active),
  "Bloqueada": t => t.taskLinks.some(l => l.blocked),
  "Todas concluídas": t => !!t.taskLinks.length && t.taskLinks.every(l => l.done),
  "Só no Movidesk": t => !!t.taskLinks.length && t.taskLinks.every(l => l.source === "Movidesk"),
  "Cancelada": t => t.taskLinks.some(l => /^(cancelad[ao]|cancelled|canceled)\b/.test(norm(l.state || ""))),
};
const searchKey = (value: string) => norm(value).replace(/\bcopermutum\b/g, "coopermutum");
export function matchesRecord(record: Ticket | Task, query: string) {
  if (!query) return true;
  const fields = "subject" in record
    ? [record.subject, record.createdBy, record.sourceClient, record.status, record.category, record.adjustment,
      ...record.taskLinks.flatMap(l => [l.id, l.owner, l.state, l.version, l.type])]
    : [record.title, record.state, record.version];
  return searchKey([record.id, record.client, record.owner, ...fields].join(" ")).includes(searchKey(query).replace(/^#/, ""));
}
export function taskLinkRows(tickets: Ticket[]) {
  return [
    ["Ticket", "Projeto", "Natureza", "Status do atendimento", "Tarefa", "Fonte", "Tipo", "Status da tarefa", "Responsável pela tarefa", "Bloqueada", "Versão entregue", "Última alteração no Azure"],
    ...tickets.flatMap(t => {
      const base = [t.id, t.client, t.adjustment, t.status];
      return t.taskLinks.length ? t.taskLinks.map(l => [...base, l.id, l.source, l.type, l.state, l.owner,
        l.source === "Azure DevOps" ? (l.blocked ? "Sim" : "Não") : "", l.version, l.changed]) : [[...base, "Sem tarefa", "", "", "", "", "", "", ""]];
    }),
  ];
}

export const categoryOf = (t: Ticket) => t.category?.trim() || "Sem categoria";
export const statusOf = (t: Ticket) => t.status?.trim() || "Sem status";
export function categoryMatrix(tickets: Ticket[]) {
  const unique = [...new Map(tickets.map(t => [t.id, t])).values()];
  const counts = new Map<string, Map<string, number>>();
  const totals = new Map<string, number>();
  for (const t of unique) {
    const category = categoryOf(t), status = statusOf(t);
    const row = counts.get(category) ?? new Map<string, number>();
    row.set(status, (row.get(status) || 0) + 1);
    counts.set(category, row);
    totals.set(status, (totals.get(status) || 0) + 1);
  }
  const statuses = [...totals.keys()].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const rows = [...counts].map(([category, row]) => ({
    category, cells: statuses.map(s => row.get(s) || 0), total: [...row.values()].reduce((a,b) => a + b, 0),
  })).sort((a,b) => b.total - a.total || a.category.localeCompare(b.category, "pt-BR"));
  return { statuses, rows, totals: statuses.map(s => totals.get(s)!), total: unique.length };
}

export function mondayCsv(tickets: Ticket[]) {
  const unique = [...new Map(tickets.map(t => [t.id, t])).values()];
  return csv([
    ["Item", "ID Movidesk", "Projeto", "Categoria", "Status", "Responsável", "Urgência", "Abertura", "Solução", "Tarefas", "Versões", "Organização de origem"],
    ...unique.map(t => [`#${t.id} · ${t.subject}`, t.id, t.client, categoryOf(t), statusOf(t), t.owner, t.urgency, t.created, t.completed,
      t.taskLinks.map(l => `#${l.id} · ${l.state || "Sem status"} (${l.source})`).join(" | ") || "Sem tarefa",
      [...new Set(t.taskLinks.map(l => l.version).filter(Boolean))].join(" | "), t.sourceClient || t.client]),
  ], ",");
}

export function readRoster(source: string, projects: Project[]): RosterEntry[] {
  const file = JSON.parse(source.replace(/^\uFEFF/, ""));
  if (file?.formato !== "hub-equipe-v1" || !Array.isArray(file.equipe) || !file.equipe.length || file.equipe.length > 200)
    throw new Error("Selecione um JSON de equipe do Hub.");
  const seen = new Set<string>();
  return file.equipe.map((r: RosterEntry) => {
    if (!r || ![r.name, r.email, r.owner, r.client].every(v => typeof v === "string")
      || !r.name.trim() || typeof r.goLive !== "boolean" || (r.client && !projects.some(p => p.client === r.client)))
      throw new Error("Revise os campos e os projetos da equipe.");
    const key = norm(r.email || r.name);
    if (seen.has(key)) throw new Error("Consultor duplicado na equipe.");
    seen.add(key);
    return { name: r.name.trim(), email: r.email.trim(), client: r.client, owner: r.owner.trim(), goLive: r.goLive };
  });
}

type ChartPoint = {
  key: string; label: string; opened: number; solved: number; corrections: number; completed: number;
  adaptations: number; improvements: number; unclassified: number; measured: number; within: number; sla: number | null;
};
export function implementationSeries(from: string, to: string, view: ReturnType<typeof selectPortfolio>) {
  const start = new Date(from + "T00:00:00Z");
  const end = new Date(to + "T00:00:00Z");
  const daily = end.getTime() - start.getTime() < 45 * 86400000;
  const width = daily ? 10 : 7;
  const buckets = new Map<string, ChartPoint>();
  if (!daily) start.setUTCDate(1);
  while (start <= end && buckets.size < 240) {
    const key = start.toISOString().slice(0, width);
    const label = daily ? key.slice(5).split("-").reverse().join("/")
      : start.toLocaleString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "") + "/" + key.slice(2,4);
    buckets.set(key, { key, label, opened: 0, solved: 0, corrections: 0, completed: 0,
      adaptations: 0, improvements: 0, unclassified: 0, measured: 0, within: 0, sla: null });
    if (daily) start.setUTCDate(start.getUTCDate() + 1);
    else start.setUTCMonth(start.getUTCMonth() + 1);
  }
  const find = (date?: string | null) => date && date >= from && date <= to ? buckets.get(date.slice(0,width)) : undefined;
  for (const t of view.opened) {
    const point = find(t.created);
    if (!point) continue;
    point.opened++;
    if (t.adjustment === "Adequação") point.adaptations++;
    if (t.adjustment === "Melhoria") point.improvements++;
    if (t.adjustment === "A classificar") point.unclassified++;
  }
  for (const t of view.solved) {
    const point = find(t.completed);
    if (!point) continue;
    point.solved++;
    if (t.sla === "within") point.within++;
    if (t.sla === "within" || t.sla === "outside") point.measured++;
  }
  const correctionRows = [...view.tasks.filter(t => norm(t.type) === "correcao clientes"), ...view.linkedCorrections];
  const corrections = [...new Map(correctionRows.map(t => [t.id,t])).values()];
  let undated = 0;
  for (const task of corrections) {
    const opened = find(task.created);
    const completed = find(task.completed);
    if (opened) opened.corrections++;
    if (completed) completed.completed++;
    if (!task.completed && /^(concluid[oa]|closed|done|resolved|completed)$/.test(norm(task.state))) undated++;
  }
  const points = [...buckets.values()];
  for (const p of points) if (p.measured) p.sla = Math.round(p.within * 1000 / p.measured) / 10;
  return { daily, points, undated };
}

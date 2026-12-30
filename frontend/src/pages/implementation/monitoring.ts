import {taskSla} from "./portfolio.ts";
import type { Data, Filter, Project, Task, Ticket, selectPortfolio } from "./portfolio";

export type Change = { at: string; by: number; title: string; owner: string; due: string; status: string };
export type Entry = {
  id: string; kind: "action" | "delivery"; client: string; ticket: number | null; task: number | null;
  version: string; changes: Change[];
};
export type Rules = { idleHours: number; slaHours: number; criticalDays: number; warningDays: number; staleMinutes: number; impactWeight:number; dependencyWeight:number; deadlineWeight:number; criticalScore:number };
export type Readiness={client:string;checked:string[];by:number;at:string};
export type Monitoring = { asOf?:string; issues?: {source:string;at:string;errors:number|null}[]; today?:string; portfolioRevision?:string; movidesk: string | null; azure: string | null; plan: { readiness?:Readiness[]; revision: string; rules: Rules; entries: Entry[] } | null };
export type View = ReturnType<typeof selectPortfolio>;
export const latest = (e: Entry) => e.changes[e.changes.length - 1];
export const pending = (e: Entry) => !["Concluída","Cancelada","Validada pelo cliente"].includes(latest(e).status);
export const dayDiff = (later: string, earlier: string) => Math.round((Date.parse(later)-Date.parse(earlier))/86400000);
export const defaultRules: Rules = { idleHours: 48, slaHours: 4, criticalDays: 3, warningDays: 15, staleMinutes: 120, impactWeight:4, dependencyWeight:1, deadlineWeight:2, criticalScore:4 };
export const getEntry = (entries: Entry[], t: Task) => entries.find(e =>
  e.kind === "delivery" && e.client === t.client && e.task === t.id && e.version === t.version);
export const taskStage = (t: Task, entries: Entry[]) => {
  const entry = getEntry(entries,t);
  const state = (t.state ?? "").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim().replace(/^\d+\s*[-–—.:)]\s*/,"");
  if (/^(cancelad[oa]|cancelled|canceled|removid[oa]|removed|descartad[oa]|excluid[oa]|deleted|rejected|duplicad[oa]|duplicate)\b/.test(state)) return "Cancelada";
  if (t.active && t.blocked) return "Bloqueada";
  if (entry) return latest(entry).status;
  if (t.version) return "Versão informada";
  if (t.completed || /^(concluid[oa]|resolvid[oa]|fechad[oa]|encerrad[oa]|closed|done|resolved|completed)\b/.test(state)) return "Aguardando versão";
  if (/homologa|qualidade|teste/.test(state)) return "Qualidade / homologação";
  return state ? "Desenvolvimento" : "Sem status";
};
export function health(p: Project, tickets: Ticket[], tasks: Task[], today: string, entries: Entry[], rules: Rules, asOf?:string) {
  tickets = tickets.filter(t => t.open);
  tasks = tasks.filter(t => t.active);
  const days = p.forecast && !p.live && !p.pending && (!p.start || p.start <= today) ? dayDiff(p.forecast,today) : null;
  const commitments = entries.filter(e => e.client === p.client && pending(e));
  const blocked = tasks.filter(t => t.blocked).length;
  const critical = tickets.filter(t => t.critical).length;
  const overdue = tickets.filter(t => t.overdue).length;
  const late = commitments.filter(e => latest(e).due < today).length;
  const openSteps = (p.journey?.steps ?? []).filter(step => !step.done && step.phase !== "Go-live" &&
    (!p.live || step.phase === "Pós-go-live" || step.phase === "Transição ao suporte"));
  const blockedStep = openSteps.some(step=>step.status==="Bloqueada");
  const lateStep = openSteps.some(step=>step.due && step.due < today);
  const impediment = !!p.blocker || commitments.some(e => ["Bloqueada","Reprovada"].includes(latest(e).status));
  const near = days !== null && days <= rules.warningDays;
  const sla = tasks.filter(t=>{const deadline=taskSla(t);return deadline && (asOf ? Date.parse(deadline)<Date.parse(asOf) : deadline.slice(0,10)<today);}).length;
  const promises = tasks.filter(t=>t.signal?.promise && t.signal.promise<today).length;
  const agreed = tasks.filter(t=>t.signal?.agreed && t.signal.agreed<today).length;
  const waiting = tasks.filter(t=>t.signal?.lastContact?.kind==="request").length;
  const customer = commitments.filter(e=>/cliente/i.test(latest(e).owner)).length;
  const dependencies = tasks.filter(t=>!t.blocked && t.signal?.requested).length;
  const score=(critical+blocked+Number(blockedStep)+Number(impediment))*rules.impactWeight
    + (overdue+sla+promises+agreed+late+Number(lateStep))*rules.deadlineWeight
    + (customer+waiting+dependencies)*rules.dependencyWeight;
  const count=(n:number,one:string,many:string)=>n && n+" "+(n===1?one:many);
  const reasons = [count(sla,"SLA de tarefa vencido","SLAs de tarefas vencidos"),count(promises,"promessa vencida","promessas vencidas"),
    count(agreed,"prazo combinado vencido","prazos combinados vencidos"),waiting && (waiting+" sem retorno do Desenvolvimento"),
    count(customer,"pendência do cliente","pendências do cliente"), count(dependencies,"prioridade solicitada","prioridades solicitadas"),blockedStep && "Fase bloqueada", lateStep && "Fase em atraso", impediment && "Impedimento", days !== null && days < 0 && "Previsão vencida",
    critical && "Crítico", overdue && "Prazo vencido", blocked && "Tarefa bloqueada", late && "Compromisso vencido",
    near && days! >= 0 && (tickets.length || commitments.length || tasks.length) && "Virada próxima com pendências"].filter(Boolean) as string[];
  const level = p.pending ? "A confirmar" : blockedStep ? "Crítico" :
    p.live ? (lateStep ? "Atenção" : "Produção") : p.start && p.start > today ? (lateStep ? "Atenção" : "Planejado") :
    score>=rules.criticalScore || (days !== null && (days < 0 || (days <= rules.criticalDays && reasons.length))) ? "Crítico" :
    reasons.length ? "Atenção" : days === null ? "Sem previsão" : "Normal";
  return { score, level, reasons, days, blocked, critical, overdue, late, commitments };
}
export function weekly(tickets: Ticket[], today: string,from="") {
  return [0,7].map(start => {
    const inWeek = (d: string | null) => !!d && d>=from && dayDiff(today,d) >= start && dayDiff(today,d) < start+7;
    const opened = tickets.filter(t=>inWeek(t.created)).length;
    const solved = tickets.filter(t=>inWeek(t.completed)).length;
    const day=(offset:number)=>new Date(Date.parse(today)-offset*86400000).toISOString().slice(0,10);
    const first=day(start+6);
    return { opened, solved, balance: opened-solved,from:first<from?from:first,to:day(start) };
  }).filter(w=>w.from<=w.to);
}
export function monitor(data: Data, view: View, filter: Filter) {
  const entries = data.monitoring?.plan?.entries ?? [];
  const rules = {...defaultRules,...data.monitoring?.plan?.rules};
  const now = Date.parse(data.asOf);
  const idle = view.backlog.filter(t => !t.paused && t.lastMovement && now-Date.parse(t.lastMovement) >= rules.idleHours*3600000);
  const due = view.backlog.filter(t => !t.paused && t.due && Date.parse(t.due)>now && Date.parse(t.due)-now <= rules.slaHours*3600000);
  const ageRows: Ticket[][] = [[],[],[],[]];
  const sectors = new Map<string, number>();
  for (const t of view.backlog) {
    const age = dayDiff(data.today,t.created);
    ageRows[age<8 ? 0 : age<16 ? 1 : age<31 ? 2 : 3].push(t);
    const sector = t.department || "Sem setor";
    sectors.set(sector,(sectors.get(sector) ?? 0)+1);
  }
  const reopened = view.matching.filter(t => t.reopened && t.reopened >= filter.from && t.reopened <= filter.to);
  const projects = view.summaries.map(s => ({ ...s, ...health(s.p,s.rows,s.pending,data.today,entries,rules,data.asOf),
    team: data.users.filter(u=>s.p.consultants.includes(u.id) || u.rosterProjects?.includes(s.p.client)).map(u=>u.name),
    projectTasks: view.tasks.filter(t => t.client === s.p.client) }));
  const selected = filter.phase === "production" ? [] : entries.filter(e => projects.some(s => s.p.client === e.client));
  return { projects, weekly: weekly(view.matching,filter.to,filter.from), rules, idle, due, ageRows, ages: ageRows.map(rows=>rows.length), sectors, reopened, selected };
}
export type Report = ReturnType<typeof monitor>;

// Janelas cumulativas desde a entrada efetiva. Saldo aberto sempre representa a situação atual.
export function stabilization(data: Data, f: Filter, user: number, days: number, select: typeof selectPortfolio) {
  if (!data.production) return [];
  return data.config.projects.filter(p => p.live && (!f.client || f.client === p.client)).map(p => {
    const until = new Date(Date.parse(p.live)+(days-1)*86400000).toISOString().slice(0,10);
    const to = [until,data.today,f.to].sort()[0];
    const from = p.live>f.from?p.live:f.from;
    const scope = select(data, { ...f, client:p.client, phase:"production", from, to }, user);
    const rows = scope.opened;
    const issues = new Map<string,number>();
    for (const t of rows) {
      const label = [t.department, t.category].filter(Boolean).join(" · ");
      if (label) issues.set(label,(issues.get(label) ?? 0)+1);
    }
    const top = [...issues].filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1])[0];
    const correctionRows = scope.tasks.filter(t => /corre/i.test(t.type) && t.active && t.created >= from && t.created <= to);
    const trainingRows = rows.filter(t=>/d[uú]vida|treinamento/i.test(t.category ?? ""));
    return {p, from, to, rows, trainingRows, correctionRows, count: rows.length, open: rows.filter(t=>t.open).length, critical: rows.filter(t=>t.critical).length,
      training: trainingRows.length, corrections: correctionRows.length,
      support: rows.filter(t=>t.support && t.open).length, top: top ? top[0]+" ("+top[1]+")" : "—" };
  }).filter(s=>s.from<=s.to);
}

import { defaults, readPlan, type Plan } from "./ImplementationPlan";
import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { deliveryVersions } from "../domain/AzureDeliveryVersion";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { type Access, type Portfolio } from "../domain/Implementation";
import { normalizeOperationalText } from "../domain/OperationalLifecycleRules";
import { qualityTaskActive, qualityTaskCompleted } from "../domain/OperationalQualityEvidence";
import { portfolioData, readPortfolio, productionOpenings } from "./ImplementationService";
import { NotificationService, type AppNotification } from "./NotificationService";

type Data = Awaited<ReturnType<typeof portfolioData>>;
type History = { id: number; workItemId: number; field: string; oldValue: string | null; newValue: string | null; changedAt: Date };
const fields: Record<string, string> = {
  state: "Status", assignedToName: "Responsável", prioritized: "Priorização", blockedProcess: "Bloqueio",
  deliveredVersion: "Versão entregue", registeredVersion: "Versão registrada",
};

export function topicEnabled(kind: AppNotification["kind"], config: Portfolio) {
  const topic = kind === "SIMER_VERSION" ? "versions" : kind === "AZURE_COMPLETED" ? "completed" :
    kind === "AZURE_UPDATED" ? "updated" : "operation";
  return config.alertTopics?.[topic] !== false;
}

export function isAlertRecipient(user: Access, config: Portfolio) {
  return !!config.alertsSince && user.userId === config.recipientId && user.role !== "ADMIN"
    && user.permissions?.includes("implementation-lead") === true && !user.permissions.includes("implementation-consultant");
}

// Uma tarefa compartilhada pode ser consultada pelo ticket autorizado. Não usar o título ou o cliente de origem nesse caso.
type Target = {client: string; record: string};
function targets(data: Data) {
  const result = new Map<number, Map<string, Target>>();
  const include = (id: number, client: string, record: string) => {
    const clients = result.get(id) ?? new Map<string, Target>();
    if (!clients.has(client)) clients.set(client, { client, record });
    result.set(id, clients);
  };
  for (const task of data.view.tasks) if (task.linked.length) include(task.id, task.client, `task:${task.id}`);
  for (const ticket of data.view.tickets) for (const link of ticket.taskLinks)
    if (link.source === "Azure DevOps") include(link.id, ticket.client, `ticket:${ticket.id}`);
  return result;
}

export function implementationEvents(data: Data, history: History[], userId: number, since: Date, now: Date, plan?: Plan) {
  const events = new Map<string, AppNotification>();
  const add = (record: string, event: string, kind: AppNotification["kind"], title: string, message: string, at: Date) => {
    if (!at || at < since || at > now || !Number.isFinite(at.getTime())) return;
    const key = `impl:${userId}:${record}:${event}`;
    const [entity, id] = record.split(":");
    events.set(key, { key, kind, title, message, occurredAt: at, path: `/implantacao?${entity}=${id}` });
  };
  const rules = plan?.rules ?? defaults;
  const rows = new Map(data.rows.map(r => [r.movideskId, r]));
  for (const t of data.view.tickets) {
    const raw = rows.get(t.id)!;
    const key = `ticket:${t.id}`;
    const message = [t.client, "#"+t.id, t.subject, t.createdBy && "Aberto por "+t.createdBy].filter(Boolean).join(" · ");
    if (raw.createdDate >= since) add(key, "open", "OPERATION_ALERT",
      t.critical ? "Implantação · Novo atendimento crítico" : t.creators?.length ? "Implantação · Atendimento aberto por consultor" : "Implantação · Novo atendimento", message,
      raw.createdAt > raw.createdDate ? raw.createdAt : raw.createdDate);
    if (t.open) {
      const activity = +t.lastMovement;
      const idle = new Date(activity + rules.idleHours * 3600000);
      if (!t.paused && now >= idle) add(key, `idle:${activity}`, "OPERATION_ALERT", `Implantação · Sem movimentação há ${rules.idleHours}h ou mais`, message, idle);
      if (t.due && !t.paused) {
        const warning = new Date(+t.due - rules.slaHours * 3600000);
        if (now < t.due) add(key, `deadline:${+t.due}`, "OPERATION_ALERT", "Implantação · Prazo de solução próximo", message,
          new Date(Math.max(+warning, +raw.createdDate)));
        else add(key, `late:${+t.due}`, "OPERATION_ALERT", "Implantação · Prazo de solução vencido", message, t.due);
      }
    }
    const resolved = raw.resolvedDate ?? raw.closedDate;
    if (t.solved && resolved && resolved >= raw.createdDate) add(key, `solved:${resolved.getTime()}`, "OPERATION_ALERT", "Implantação · Atendimento resolvido", message, resolved);
  }

  const ticketRefs = new Map<string,number[]>();
  for (const t of data.view.tickets) for(const link of t.taskLinks){
    const key=JSON.stringify([t.client,link.id]);
    ticketRefs.set(key,[...(ticketRefs.get(key)??[]),t.id]);
  }
  const related=(client:string,id:number)=>{
    const refs=ticketRefs.get(JSON.stringify([client,id]))??[];
    return refs.length ? " · Ticket "+refs.slice(0,3).map(n=>"#"+n).join(", ")+(refs.length>3?" +"+(refs.length-3):"") : "";
  };
  const byTask = targets(data);
  const changes = new Map<number, History[]>();
  for (const change of history) {
    if (change.oldValue === change.newValue || !fields[change.field]) continue;
    const list = changes.get(change.workItemId) ?? [];
    list.push(change);
    changes.set(change.workItemId, list);
  }
  const releases = new Map<string, { target: Target; item: number; version: string; at: Date }>();
  const openLinks = new Set(data.view.tickets.filter(t => t.open).flatMap(t => t.taskLinks.map(l => JSON.stringify([t.client,l.id]))));
  for (const item of data.items) for (const target of byTask.get(item.id)?.values() ?? []) {
    if (!item.azureCreatedAt) continue;
    const { client, record } = target;
    const prefix = `${client} · Tarefa #${item.id}${related(client,item.id)}`;
    const created = item.azureCreatedAt;
    const changed = item.azureChangedAt ?? created;
    const historyRows = (changes.get(item.id) ?? []).sort((a,b) => +a.changedAt - +b.changedAt || a.id - b.id);
    const firstVersion = historyRows.find(r => r.field === "deliveredVersion");
    const observe = (value: string | null, at: Date) => {
      for (const version of deliveryVersions(value)) {
        const key = JSON.stringify([client, version]);
        const previous = releases.get(key);
        if (!previous || at < previous.at) releases.set(key, { target, item: item.id, version, at });
      }
    };
    // Uma versão já presente antes da primeira alteração não é uma nova entrega.
    const imported = item.createdAt > created ? item.createdAt : created;
    // A data de importação ou uma revisão sem mudança de versão não comprovam entrega nova.
    observe(firstVersion ? firstVersion.oldValue : item.deliveredVersion, created);
    if (changed < since) continue;
    const initialDone = qualityTaskCompleted(item.state) && !historyRows.some(h=>h.field==="state") && changed.getTime()===created.getTime();
    if (created >= since) add(record, `new:${item.id}`, initialDone?"AZURE_COMPLETED":"AZURE_UPDATED", initialDone?"Implantação · Tarefa concluída":"Implantação · Nova tarefa",
      `${prefix} · ${item.workItemType} · ${item.state}`, item.createdAt > created ? item.createdAt : created);

    const active = qualityTaskActive(item.state);
    const state = normalizeOperationalText(item.state).replace(/^\d+\s*[-–—.:)]\s*/, "");
    const stateHistory = historyRows.filter(h => h.field === "state").at(-1);
    const stateAt = stateHistory?.changedAt ?? item.stateChangedAt ?? created;
    const cancelled = openLinks.has(JSON.stringify([client,item.id])) && /^(cancelad[oa]|cancelled|canceled)\b/.test(state);
    const review = active && /^(?:em homologacao|aguardando (?:homologacao|validacao)|homologacao)\b/.test(state);
    if (cancelled)
      add(record, `cancel:${item.id}:${+stateAt}`, "OPERATION_ALERT", "Implantação · Tarefa cancelada com ticket aberto", prefix, stateAt);
    if (review)
      add(record, `review:${item.id}:${+stateAt}`, "AZURE_UPDATED", "Implantação · Aguardando homologação", prefix, stateAt);
    const lastBlock = historyRows.filter(h => h.field === "blockedProcess").at(-1);
    if (active && item.blockedProcess && created >= since && !lastBlock)
      add(record, `blocked:${item.id}`, "AZURE_UPDATED", "Implantação · Tarefa bloqueada", prefix, imported);
    const batches = new Map<number, History[]>();
    for (const h of historyRows) {
      if (h.field === "deliveredVersion") observe(h.newValue, h.changedAt);
      const time = h.changedAt.getTime();
      const batch = batches.get(time) ?? [];
      batch.push(h);
      batches.set(time, batch);
    }
    for (const [time, batch] of batches) {
      const finalState = batch.filter(h => h.field === "state").at(-1);
      const done = qualityTaskCompleted(finalState?.newValue ?? "");
      const blocked = !done && active && item.blockedProcess !== false && lastBlock?.newValue === "true" && batch.includes(lastBlock);
      const detail = batch.filter(h => {
        if (h.field === "state") return h === finalState && !(h === stateHistory && (review || cancelled));
        if (h.field === "blockedProcess") return active && h === lastBlock && (h.newValue !== "true" || blocked);
        return true;
      }).filter(h => h.field !== "deliveredVersion" || !deliveryVersions(h.newValue).length).map(h => {
        const value = h.newValue === "true" ? "Sim" : h.newValue === "false" ? "Não" : h.newValue || "Removido";
        return `${fields[h.field]} · ${value}`;
      });
      if (detail.length) add(record, `change:${item.id}:${time}`, done ? "AZURE_COMPLETED" : "AZURE_UPDATED",
        blocked ? "Implantação · Tarefa bloqueada" : done ? "Implantação · Tarefa concluída" : "Implantação · Tarefa atualizada",
        `${prefix} · ${detail.join(" · ")}`, new Date(time));
    }
    // Revisão que alterou apenas campos não rastreados no histórico.
    const closedNow = qualityTaskCompleted(item.state) && +(item.azureClosedAt ?? item.stateChangedAt ?? 0) === +changed;
    if (changed > created && !((review || cancelled) && +stateAt === +changed) && (!historyRows.length || historyRows.at(-1)!.changedAt < changed))
      add(record, `rev:${item.id}:${item.revision ?? changed.getTime()}`, closedNow ? "AZURE_COMPLETED" : "AZURE_UPDATED",
        closedNow ? "Implantação · Tarefa concluída" : "Implantação · Tarefa atualizada", `${prefix} · ${item.state}`, changed);
  }
  for (const { target: { client, record }, item, version, at } of releases.values()) {
    add(record, `release:${version}`, "SIMER_VERSION", `Implantação · Versão ${version}`, `${client} · Versão informada na tarefa #${item}${related(client,item)}`, at);
  }
  const day = coordinationDayKey(now);
  const morning = new Date(day + "T08:00:00-03:00");
  const projects = data.view.config.projects;
  const active = new Set(projects.map(p => p.client));
  const backlog = data.view.tickets.filter(t => t.open);
  const entries = (plan?.entries ?? []).filter(e => active.has(e.client));
  const pending = entries.filter(e => !["Concluída","Cancelada","Validada pelo cliente"].includes(e.changes.at(-1)!.status));
  const summary = "resumo:1";
  for (const [index,p] of projects.entries()) {
    if (p.forecastChange) add(summary, `forecast:${index}:${Date.parse(p.forecastChange.at)}`, "OPERATION_ALERT", "Implantação · Previsão de go-live alterada",
      `${p.client} · ${p.forecast || "Sem previsão"}`, new Date(p.forecastChange.at));
    if (!p.forecast) continue;
    const days = Math.round((Date.parse(p.forecast)-Date.parse(day))/86400000);
    const blocked = p.blocker || data.view.tasks.some(t => t.client === p.client && t.active && t.blocked) ||
      data.view.tickets.some(t => t.client === p.client && t.open && (t.critical || t.overdue || t.taskLinks.some(l => l.active && l.blocked))) ||
      pending.some(e => e.client === p.client && ["Bloqueada","Reprovada"].includes(e.changes.at(-1)!.status));
    if ([15,7,3,1,0].includes(days) || (blocked && days >= 0 && days <= rules.warningDays))
      add(summary, `go:${index}:${day}:${blocked ? 1 : 0}`, "OPERATION_ALERT",
        blocked ? "Implantação · Virada com impedimentos" : "Implantação · Go-live próximo",
        `${p.client} · ${days ? "Faltam " + days + " dia(s)" : "Virada prevista para hoje"}`, morning);
  }
  for (const entry of pending) {
    const last = entry.changes.at(-1)!;
    const before = entry.changes.at(-2);
    if (before && last.due !== before.due) add(summary, `due:${entry.id}:${Date.parse(last.at)}`, "OPERATION_ALERT",
      "Implantação · Prazo alterado", `${entry.client} · ${last.title} · ${last.due}`, new Date(last.at));
    if (last.due < day) add(summary, `pending:${entry.id}:${last.due}`, "OPERATION_ALERT",
      "Implantação · Compromisso vencido", `${entry.client} · ${last.owner} · ${last.title}`,
      new Date(Math.max(Date.parse(last.at), Date.parse(last.due + "T08:00:00-03:00")+86400000)));
  }
  if (projects.length) {
    const lastMorning = +morning > +now ? +morning - 86400000 : +morning;
    const monday = lastMorning - ((new Date(lastMorning).getUTCDay()+6)%7)*86400000;
    for (const [period, at, length] of [["diário",lastMorning,1],["semanal",monday,7]] as const) {
      const inWindow = (date: string|null) => date && date >= coordinationDayKey(new Date(at-length*86400000)) && date < coordinationDayKey(new Date(at));
      const tickets = data.view.tickets;
      add(summary, `digest:${length}:${at}`, "OPERATION_ALERT", `Implantação · Resumo ${period}`,
        `${tickets.filter(t=>inWindow(t.created)).length} aberturas · ${tickets.filter(t=>inWindow(t.completed)).length} soluções · Agora: ${backlog.length} em aberto e ${pending.length} compromissos pendentes`, new Date(at));
    }
  }
  return [...events.values()].sort((a,b) => b.occurredAt.getTime() - a.occurredAt.getTime());
}

export async function implementationAlerts(user: Access) {
  const { config } = await readPortfolio();
  const service = new NotificationService();
  const preferences = await service.preferences(user.userId);
  if (!isAlertRecipient(user, config)) return { enabled: false, notifications: [], preferences };
  const now = new Date();
  const since = new Date(Math.max(Date.parse(config.alertsSince!), now.getTime() - 45 * 86400000));
  const projects = config.projects.filter(p => !p.pending && !p.live && (!p.start || p.start <= coordinationDayKey(now)));
  const data = await portfolioData(user, { revision: config.revision, teams: config.teams, projects }, config.roster, true);
  const ids = [...targets(data).keys()];
  const history = ids.length ? await prisma.$queryRaw<History[]>(Prisma.sql`
    SELECT "id", "workItemId", "field", "oldValue", "newValue", "changedAt" FROM "AzureWorkItemHistory"
    WHERE "workItemId" IN (${Prisma.join(ids)}) AND "changedAt" >= ${since}
      AND "field" IN ('state','assignedToName','prioritized','blockedProcess','registeredVersion','deliveredVersion')
  `) : [];
  const [{plan}, production] = await Promise.all([readPlan(), productionOpenings(user,config,since)]);
  const alerts = implementationEvents(data, history, user.userId, since, now, plan);
  for(const t of production) if(t.date>=since && t.date<=now) alerts.push({
    key:`impl:${user.userId}:ticket:${t.id}:open`,kind:"OPERATION_ALERT",occurredAt:t.date,
    title:"Produção · Atendimento aberto por consultor",
    message:`${t.client} · #${t.id} · ${t.subject} · Aberto por ${t.author}`,
    path:`/implantacao?ticket=${t.id}&fase=production`,
  });
  const visible = alerts.filter(item => topicEnabled(item.kind, config)).sort((a,b)=>+b.occurredAt-+a.occurredAt).filter(item =>
    item.kind === "SIMER_VERSION" ? preferences.simerVersion : item.kind === "AZURE_COMPLETED" ? preferences.azureCompleted
      : item.kind === "AZURE_UPDATED" ? preferences.azureUpdated : true).slice(0, 100);
  return { enabled: true, notifications: await service.withReadState(user.userId, visible), preferences };
}

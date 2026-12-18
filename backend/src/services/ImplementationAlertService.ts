import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { deliveryVersions } from "../domain/AzureDeliveryVersion";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { type Access, type Portfolio } from "../domain/Implementation";
import { qualityTaskCompleted } from "../domain/OperationalQualityEvidence";
import { portfolioData, readPortfolio } from "./ImplementationService";
import { NotificationService, type AppNotification } from "./NotificationService";

type Data = Awaited<ReturnType<typeof portfolioData>>;
type History = { id: number; workItemId: number; field: string; oldValue: string | null; newValue: string | null; changedAt: Date };
const fields: Record<string, string> = {
  state: "Status", assignedToName: "Responsável", prioritized: "Priorização", blockedProcess: "Bloqueio",
  deliveredVersion: "Versão entregue", registeredVersion: "Versão registrada",
};

export function isAlertRecipient(user: Access, config: Portfolio) {
  return !!config.alertsSince && user.userId === config.recipientId && user.role !== "ADMIN"
    && user.permissions?.includes("implementation-lead") === true && !user.permissions.includes("implementation-consultant");
}

// Uma tarefa compartilhada pode ser consultada pelo ticket autorizado. Não usar o título ou o cliente de origem nesse caso.
function targets(data: Data) {
  const result = new Map<number, { client: string; record: string }>();
  for (const task of data.view.tasks) result.set(task.id, { client: task.client, record: `task:${task.id}` });
  for (const ticket of data.view.tickets) for (const link of ticket.taskLinks) {
    if (link.source === "Azure DevOps" && !result.has(link.id))
      result.set(link.id, { client: ticket.client, record: `ticket:${ticket.id}` });
  }
  return result;
}

export function implementationEvents(data: Data, history: History[], userId: number, since: Date, now: Date) {
  const events = new Map<string, AppNotification>();
  const add = (record: string, event: string, kind: AppNotification["kind"], title: string, message: string, at: Date) => {
    if (!at || at < since || at > now || !Number.isFinite(at.getTime())) return;
    const key = `impl:${userId}:${record}:${event}`;
    const [entity, id] = record.split(":");
    events.set(key, { key, kind, title, message, occurredAt: at, path: `/implantacao?${entity}=${id}` });
  };
  const rows = new Map(data.rows.map(r => [r.movideskId, r]));
  for (const t of data.view.tickets) {
    const raw = rows.get(t.id)!;
    const key = `ticket:${t.id}`;
    const message = `${t.client} · #${t.id} · ${t.subject}`;
    if (raw.createdDate >= since) add(key, "open", "OPERATION_ALERT",
      t.critical ? "Implantação · Novo atendimento crítico" : "Implantação · Novo atendimento", message,
      raw.createdAt > raw.createdDate ? raw.createdAt : raw.createdDate);
    const resolved = raw.resolvedDate ?? raw.closedDate;
    if (t.solved && resolved) add(key, `solved:${resolved.getTime()}`, "OPERATION_ALERT", "Implantação · Atendimento resolvido", message, resolved);
  }

  const byTask = targets(data);
  const changes = new Map<number, History[]>();
  for (const change of history) {
    if (change.oldValue === change.newValue || !fields[change.field]) continue;
    const list = changes.get(change.workItemId) ?? [];
    list.push(change);
    changes.set(change.workItemId, list);
  }
  const releases = new Map<string, { item: number; version: string; at: Date }>();
  for (const item of data.items) {
    const target = byTask.get(item.id);
    if (!target || !item.azureCreatedAt) continue;
    const { client, record } = target;
    const prefix = `${client} · Tarefa #${item.id}`;
    const created = item.azureCreatedAt;
    const changed = item.azureChangedAt ?? created;
    const historyRows = (changes.get(item.id) ?? []).sort((a,b) => a.id - b.id);
    const firstVersion = historyRows.find(r => r.field === "deliveredVersion");
    const observe = (value: string | null, at: Date) => {
      for (const version of deliveryVersions(value)) {
        const key = JSON.stringify([client, version]);
        const previous = releases.get(key);
        if (!previous || at < previous.at) releases.set(key, { item: item.id, version, at });
      }
    };
    // Uma versão já presente antes da primeira alteração não é uma nova entrega.
    observe(firstVersion ? firstVersion.oldValue : item.deliveredVersion, created);
    if (changed < since) continue;
    if (created >= since) add(record, `new:${item.id}`, "AZURE_UPDATED", "Implantação · Nova tarefa",
      `${prefix} · ${item.workItemType} · ${item.state}`, item.createdAt > created ? item.createdAt : created);

    const batches = new Map<number, History[]>();
    for (const h of historyRows) {
      if (h.field === "deliveredVersion") observe(h.newValue, h.changedAt);
      const time = h.changedAt.getTime();
      const batch = batches.get(time) ?? [];
      batch.push(h);
      batches.set(time, batch);
    }
    for (const [time, batch] of batches) {
      const blocked = batch.some(h => h.field === "blockedProcess" && h.newValue === "true");
      const done = batch.some(h => h.field === "state" && qualityTaskCompleted(h.newValue ?? ""));
      const detail = batch.filter(h => h.field !== "deliveredVersion" || !deliveryVersions(h.newValue).length).map(h => {
        const value = h.newValue === "true" ? "Sim" : h.newValue === "false" ? "Não" : h.newValue || "Removido";
        return `${fields[h.field]} · ${value}`;
      });
      if (detail.length) add(record, `change:${item.id}:${time}`, done ? "AZURE_COMPLETED" : "AZURE_UPDATED",
        blocked ? "Implantação · Tarefa bloqueada" : done ? "Implantação · Tarefa concluída" : "Implantação · Tarefa atualizada",
        `${prefix} · ${detail.join(" · ")}`, new Date(time));
    }
    // Revisão que alterou apenas campos não rastreados no histórico.
    if (changed > created && (!historyRows.length || historyRows.at(-1)!.changedAt < changed))
      add(record, `rev:${item.id}:${item.revision ?? changed.getTime()}`, "AZURE_UPDATED",
        "Implantação · Tarefa atualizada", `${prefix} · ${item.state}`, changed);
  }
  for (const { item, version, at } of releases.values()) {
    const { client, record } = byTask.get(item)!;
    add(record, `release:${version}`, "SIMER_VERSION", `Implantação · Versão ${version}`, `${client} · Versão informada na tarefa #${item}`, at);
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
  const data = await portfolioData(user, { revision: config.revision, teams: [], projects }, [], true);
  const ids = [...targets(data).keys()];
  const history = ids.length ? await prisma.$queryRaw<History[]>(Prisma.sql`
    SELECT "id", "workItemId", "field", "oldValue", "newValue", "changedAt" FROM "AzureWorkItemHistory"
    WHERE "workItemId" IN (${Prisma.join(ids)}) AND "changedAt" >= ${since}
      AND "field" IN ('state','assignedToName','prioritized','blockedProcess','registeredVersion','deliveredVersion')
  `) : [];
  const alerts = implementationEvents(data, history, user.userId, since, now).filter(item =>
    item.kind === "SIMER_VERSION" ? preferences.simerVersion : item.kind === "AZURE_COMPLETED" ? preferences.azureCompleted
      : item.kind === "AZURE_UPDATED" ? preferences.azureUpdated : true).slice(0, 100);
  return { enabled: true, notifications: await service.withReadState(user.userId, alerts), preferences };
}

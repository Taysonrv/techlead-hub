import type { AzureWorkItem } from "@prisma/client";
import type { prisma } from "../database/prisma";
import { deliveryScope } from "../domain/AzureDelivery";
import { AZURE_PRODUCTIVITY_TYPES } from "../domain/AzureProductivityRules";
import { phaseAt, type Project } from "../domain/Implementation";
import { qualityTaskActive, qualityTaskCompleted } from "../domain/OperationalQualityEvidence";
import { resolveSimerClient } from "../domain/OperationalScope";
import { azureDevOpsConfiguration } from "./AzureDevOpsClient";
import { implementationProjects, readTeamsSettings, type TeamsRoute } from "./ImplementationTeamsSettings";
import { buildImplementationTaskCard } from "./TeamsWorkflowAdaptiveCards";
import type { TeamsWorkflowOutboxRow } from "./TeamsWorkflowOutboxClient";

const created = "IMPL_TASK_CREATED";
const completed = "IMPL_TASK_COMPLETED";
export const implementationEvents = [created, completed];
const fields = {
  id: true, title: true, workItemType: true, client: true, state: true, areaPath: true, movideskTicket: true,
  azureCreatedAt: true, azureClosedAt: true, stateChangedAt: true, deliveredVersion: true,
} as const;
type Task = Pick<AzureWorkItem, keyof typeof fields>;
const types = Object.values(AZURE_PRODUCTIVITY_TYPES);

export function eventsFor(task: Task, route: TeamsRoute, project: Project) {
  const opened = task.azureCreatedAt;
  const done = qualityTaskCompleted(task.state);
  if (!route.enabled || route.client !== project.client || resolveSimerClient(task.client) !== route.client ||
      !opened || phaseAt(project, opened) !== "implementation" || (!done && !qualityTaskActive(task.state)) ||
      !types.some(type => type.toLowerCase() === task.workItemType.toLowerCase()) ||
      /\bagrosys\b/i.test(task.areaPath + " " + task.title)) return [];
  const since = new Date(route.since);
  const events: string[] = [];
  if (opened >= since) events.push(created);
  const finished = task.azureClosedAt ?? task.stateChangedAt;
  const version = task.deliveredVersion?.trim();
  if (done && version && !/^(-|—|n\/?a|não informad[oa]|sem versão|a definir)$/i.test(version)
    && (finished ?? opened) >= since && (!finished || finished >= opened)) events.push(completed);
  return events;
}

// A janela sobreposta recupera sincronizações concorrentes. Ao reiniciar, reler desde a ativação.
// A chave única na fila é compartilhada por todas as instalações do Hub.
export async function collectImplementationEvents(db: typeof prisma, routes: TeamsRoute[], lastScan: number) {
  const projects = await implementationProjects();
  const active = projects.flatMap(project => {
    const route = routes.find(r => r.enabled && r.client === project.client);
    return route ? [{ route, project }] : [];
  });
  if (!active.length) return;
  const since = new Date(Math.max(lastScan - 120_000, Math.min(...active.map(a => Date.parse(a.route.since)))));
  let cursor = 0;
  for (;;) {
    const tasks = await db.azureWorkItem.findMany({
      where: { id: { gt: cursor }, updatedAt: { gte: since }, workItemType: { in: types, mode: "insensitive" } },
      select: fields, take: 300, orderBy: { id: "asc" },
    });
    const data = tasks.flatMap(task => {
      const client = resolveSimerClient(task.client);
      const target = active.find(a => a.route.client === client);
      if (!target) return [];
      const { route, project } = target;
      return eventsFor(task, route, project).map(eventType => ({
        eventKey: `${eventType}:${task.id}`, eventType, azureWorkItemId: task.id,
        movideskId: task.movideskTicket, payload: { routeId: route.routeId },
      }));
    });
    if (data.length) await db.teamsWorkflowOutbox.createMany({ data, skipDuplicates: true });
    if (tasks.length < 300) break;
    cursor = tasks[tasks.length - 1]!.id;
  }
}

export async function prepareImplementationCard(db: typeof prisma, event: TeamsWorkflowOutboxRow) {
  const id = event.azureWorkItemId;
  const payload = event.payload;
  if (!id || !payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const [{ settings }, projects, task] = await Promise.all([
    readTeamsSettings(db), implementationProjects(),
    db.azureWorkItem.findUnique({ where: { id }, select: { ...fields, createdByName: true, iterationPath: true } }),
  ]);
  const route = settings.routes.find(r => r.enabled && r.routeId === payload.routeId);
  const project = projects.find(p => p.client === route?.client);
  if (!task || !route || !project || !eventsFor(task, route, project).includes(event.eventType)) return null;
  // Se as duas mudanças vierem juntas, a abertura pode estar em envio ou aguardando nova tentativa.
  if (event.eventType === completed) {
    const opening = await db.teamsWorkflowOutbox.findUnique({
      where: { eventKey: `${created}:${id}` }, select: { status: true, nextAttemptAt: true },
    });
    if (opening && (opening.status === "PENDING" || opening.status === "PROCESSING")) {
      return { deferUntil: new Date(Math.max(Date.now() + 30_000, opening.nextAttemptAt.getTime() + 1_000)) };
    }
  }
  // Um vínculo compartilhado não dá acesso aos dados do atendimento de outra carteira.
  const ticket = task.movideskTicket && await db.ticket.findUnique({
    where: { movideskId: task.movideskTicket, isDeleted: false }, select: { client: true, movideskId: true },
  });
  const { organization, project: azureProject } = azureDevOpsConfiguration();
  const azureUrl = "https://dev.azure.com/" + encodeURIComponent(organization || "grupo-siagri") +
    "/" + encodeURIComponent(azureProject || "simer") + "/_workitems/edit/" + id;
  return { webhook: route.webhook, card: buildImplementationTaskCard({
    id, title: task.title, client: route.client, creator: task.createdByName, azureUrl,
    ticket: ticket && resolveSimerClient(ticket.client) === route.client ? ticket.movideskId : null,
    scope: deliveryScope(task), version: event.eventType === completed ? task.deliveredVersion : null,
  }, process.env.TEAMS_TICKET_BASE_URL?.trim() || "https://suporte.aliare.co") };
}

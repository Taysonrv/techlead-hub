import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { normalizeOperationalText } from "../domain/OperationalLifecycleRules";
import {
  linkedTaskIsActive, hasOverdueCustomerReturn, hasQualityDeliveryVersion, hasQualityField, isQualitySupportTask,
  overdueQualityFirstResponse, qualityClientKey, qualityLastMovement, qualityRecordedHistory,
  qualityTaskActive, qualityTaskCompleted, qualityTicketFinalized, qualityTicketIsWaiting, qualityTicketOpen,
} from "../domain/OperationalQualityEvidence";
import {
  criticalQualityIssues, matchesQualityScope, operationalQualityHistoryScope,
  qualityDimensions, qualityHistoryCells, qualityTrendPoint,
} from "../domain/OperationalQualityHistory";
import { resolveSimerClient, scopedAzureWhere, scopedTicketWhere, PRODUCTION_CLIENTS, SUPPORT_ANALYSTS } from "../domain/OperationalScope";
import { SIMER_SERVICE_CATALOG, suggestSimerService } from "../domain/SimerServiceCatalog";
import { groupWeeklyQualityItems, qualityCalendarDate, weeklyQualityIssues, type WeeklyQualityIssue } from "../domain/WeeklyQualityRules";
import { reviewTicketClassification } from "./TicketClassificationReview";

const qualityIssues = [...weeklyQualityIssues, "completedWithoutVersion"] as const;
type QualityIssue = typeof qualityIssues[number];
const filters = {
  clients: [...PRODUCTION_CLIENTS],
  users: [...SUPPORT_ANALYSTS],
  types: ["Correção Clientes", "Evolução", "APOIO"],
};

const ticketSelect = {
  id: true, movideskId: true, subject: true, taskNumber: true, taskStatus: true, taskType: true, ticketType: true, createdDate: true,
  status: true, baseStatus: true, justification: true, client: true, owner: true, category: true, cause: true, reason: true,
  service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
  deliveredVersion: true, lastActionDate: true, lastUpdate: true, reopenedDate: true, rawData: true,
  firstResponseDate: true, slaRealResponseDate: true, firstResponseDueDate: true, slaResponseDueDate: true, responseSlaIndicator: true, slaPaused: true,
  ownerHistories: { select: { ownerName: true, changedDate: true } },
  statusHistories: { select: { status: true, changedDate: true } },
} satisfies Prisma.TicketSelect;

const taskSelect = {
  id: true, workItemType: true, title: true, state: true, createdByName: true, assignedToName: true,
  client: true, participantClients: true, module: true, registeredVersion: true, deliveredVersion: true,
  movideskTicket: true, participantMovideskTickets: true,
} satisfies Prisma.AzureWorkItemSelect;

type Ticket = Prisma.TicketGetPayload<{ select: typeof ticketSelect }>;
type Task = Prisma.AzureWorkItemGetPayload<{ select: typeof taskSelect }>;
type Dimensions = ReturnType<typeof qualityDimensions>;
type Sample = {
  id: number;
  source: "AZURE" | "MOVIDESK";
  title: string;
  state: string;
  client: string | null;
  assignedToName: string | null;
  workItemType: string;
  movideskTicket: number | null;
  taskNumber: number | null;
  registeredVersion: string | null;
  deliveredVersion: string | null;
  module: string | null;
  createdByName?: string | null;
  taskAssignedToName?: string | null;
  taskState?: string;
  taskTitle?: string;
  taskClient?: string | null;
  participantClients?: string | null;
  participantMovideskTickets?: string | null;
  category?: string | null;
  cause?: string | null;
  reason?: string | null;
  servicePath?: string | null;
  classificationReview?: ReturnType<typeof reviewTicketClassification>;
  serviceSuggestion?: ReturnType<typeof suggestSimerService>;
  lastMovement?: Date | null;
  reopenCount?: number;
  ownerHandoffs?: number;
  satisfactionScore?: number | null;
  satisfactionComment?: string | null;
  firstResponseDueAt?: Date;
};
type Occurrence = Sample & { dimensions: Dimensions; evidence: string };
type Occurrences = Record<QualityIssue, Occurrence[]>;
type Assessment = { occurrences: Occurrences; coverage: Array<{ sample: Sample; dimensions: Dimensions; filled: number; total: number }> };

export type DataQualityParams = {
  type?: string | null;
  client?: string | null;
  user?: string | null;
  issue?: string | null;
  search?: string | null;
  page?: number;
  exportAll?: boolean;
  summaryOnly?: boolean;
};

const norm = normalizeOperationalText;
const multi = (value?: string | null) => value?.split("|||").map(item => item.trim()).filter(Boolean) ?? [];
const splitValues = (value: string | null) => value?.split(/[;,\r\n]+/).map(item => item.trim()).filter(Boolean) ?? [];
const ticketIdsForTask = (task: Task) => [
  task.movideskTicket, ...splitValues(task.participantMovideskTickets).filter(token => /^\d+$/.test(token)).map(Number),
].filter((id): id is number => Boolean(id));

const serviceSegments = (values: (string | null)[]) => values.flatMap(value => value?.split("»") ?? [])
  .map(value => value.trim()).filter(value => hasQualityField(value, "service"));
const genericSegments = new Set(["atendimento ao cliente", "siagri simer", "simer", "siagri"]);
const servicePath = (ticket: Ticket) => {
  const hierarchy = serviceSegments([ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel]);
  const field = serviceSegments([ticket.service]);
  const specificity = (path: string[]) => path.filter(value => !genericSegments.has(norm(value))).length;
  return specificity(field) > specificity(hierarchy) || (specificity(field) === specificity(hierarchy) && field.length > hierarchy.length)
    ? field : hierarchy;
};
function genericService(path: string[]) {
  const labels = path.map(norm);
  return labels.some(label => label === "simer" || label === "siagri simer")
    && labels.every(label => genericSegments.has(label));
}

function buildServiceCatalog(tickets: Ticket[]) {
  const catalog = new Map(SIMER_SERVICE_CATALOG.map(item => [norm(item.path), item]));
  for (const ticket of tickets) {
    const segments = servicePath(ticket);
    const name = segments.at(-1);
    const path = segments.join(" » ");
    const key = norm(path);
    if (!name || !key.includes("simer") || genericService(segments) || catalog.has(key)) continue;
    catalog.set(key, { id: `observed:${key}`, path, name, module: segments[2] ?? null });
  }
  return [...catalog.values()];
}

function hasExclusiveTicketFlow(task: Task, ticket: Ticket, explicitTickets: readonly Ticket[]) {
  return (!task.movideskTicket || task.movideskTicket === ticket.movideskId)
    && ticketIdsForTask(task).every(id => id === ticket.movideskId)
    && !explicitTickets.some(other => other.id !== ticket.id && qualityTicketOpen(other));
}

function ticketSample(ticket: Ticket, task: Task | undefined, now: Date): Sample {
  return {
    id: ticket.id, source: "MOVIDESK", title: ticket.subject, state: ticket.status, client: ticket.client,
    assignedToName: ticket.owner, workItemType: task?.workItemType ?? ticket.taskType ?? "Atendimento Movidesk",
    movideskTicket: ticket.movideskId, taskNumber: task?.id ?? ticket.taskNumber, module: task?.module ?? null,
    registeredVersion: task?.registeredVersion ?? null, deliveredVersion: task ? task.deliveredVersion : ticket.deliveredVersion,
    taskState: task?.state, taskTitle: task?.title, taskClient: task?.client, taskAssignedToName: task?.assignedToName,
    category: ticket.category, cause: ticket.cause, reason: ticket.reason, servicePath: servicePath(ticket).join(" » ") || null,
    lastMovement: qualityLastMovement(ticket, now),
  };
}

function searchMatches(row: Sample, query: string) {
  if (/^#?\d+$/.test(query)) {
    const id = Number(query.replace(/^#/, ""));
    return row.movideskTicket === id || row.taskNumber === id;
  }
  return [row.title, row.client, row.assignedToName].some(value => norm(value).includes(query));
}

export class DataQualityService {
  private audit?: { day: number; expires: number; result: Promise<Assessment> };
  private snapshot?: { day: number; result: Promise<void> };

  public async analyze(params: DataQualityParams = {}, now = new Date()) {
    const filtersForScope = qualityDimensions({ clients: multi(params.client), users: multi(params.user), types: multi(params.type) });
    const { occurrences, coverage } = await this.assess(now);
    const query = norm(params.search);
    const summary: Record<string, number> = {};
    const selected = multi(params.issue);
    const rows = new Map<string, Sample & { issues: QualityIssue[]; evidence: Partial<Record<QualityIssue, string>> }>();

    for (const issue of qualityIssues) {
      const matching = occurrences[issue].filter(row => matchesQualityScope(row.dimensions, filtersForScope) && (!query || searchMatches(row, query)));
      summary[issue] = matching.length;
      if (selected.length ? !selected.includes(issue) : issue === "completedWithoutVersion") continue;
      for (const { dimensions: _dimensions, evidence, ...sample } of matching) {
        const key = `${sample.source}:${sample.id}`;
        const row = rows.get(key);
        if (row) {
          row.issues.push(issue);
          row.evidence[issue] = evidence;
          Object.assign(row, sample);
        } else {
          rows.set(key, { ...sample, issues: [issue], evidence: { [issue]: evidence } });
        }
      }
    }
    const completion = new Map<string, { name: string; tickets: number; filled: number; total: number }>();
    for (const row of coverage) {
      if (!matchesQualityScope(row.dimensions, filtersForScope) || (query && !searchMatches(row.sample, query))) continue;
      const name = row.sample.assignedToName?.trim() || "Sem responsável";
      const value = completion.get(name) ?? { name, tickets: 0, filled: 0, total: 0 };
      value.tickets++;
      value.filled += row.filled;
      value.total += row.total;
      completion.set(name, value);
    }
    const paging = params.page !== undefined;
    const limit = paging ? 25 : 100;
    const totalPages = Math.max(1, Math.ceil(rows.size / limit));
    const page = Number.isSafeInteger(params.page) ? Math.max(1, Math.min(params.page!, totalPages)) : 1;
    const offset = (page - 1) * limit;
    const result = params.summaryOnly ? [] : [...rows.values()];
    const history = query || paging || params.exportAll ? [] : await this.readTrend(now, filtersForScope);
    return {
      completion: [...completion.values()].sort((a, b) => a.filled / a.total - b.filled / b.total || a.name.localeCompare(b.name, "pt-BR")),
      summary, samples: params.exportAll ? result : result.slice(offset, offset + limit),
      samplesTotal: rows.size, page, totalPages, filters, trend: history,
      criticalIssues: criticalQualityIssues,
    };
  }

  public async weeklyReviewItems(now = new Date()) {
    const { occurrences } = await this.assess(now);
    return groupWeeklyQualityItems(occurrences);
  }

  public recordDailySnapshot(now = new Date()) {
    const { date } = qualityCalendarDate(now);
    const day = date.getTime();
    if (this.snapshot?.day === day) return this.snapshot.result;
    const snapshotDateKey = { scopeKey: operationalQualityHistoryScope, snapshotDate: date };
    const result = (async () => {
      const existing = await prisma.dataQualitySnapshot.findUnique({
        where: { scopeKey_snapshotDate: snapshotDateKey }, select: { id: true },
      });
      if (existing) return;
      const cells = qualityHistoryCells((await this.assess(now)).occurrences);
      await prisma.dataQualitySnapshot.createMany({
        data: [{ ...snapshotDateKey, metrics: { cells } }], skipDuplicates: true,
      });
    })().catch(error => {
      if (this.snapshot?.day === day) this.snapshot = undefined;
      throw error;
    });
    this.snapshot = { day, result };
    return result;
  }

  private async readTrend(now: Date, scope: Dimensions) {
    let historyAvailable = true;
    try {
      await this.recordDailySnapshot(now);
    } catch (error) {
      console.warn("[operational-quality] Falha ao registrar histórico diário", error);
      historyAvailable = false;
    }
    const { date } = qualityCalendarDate(now);
    const first = new Date(date);
    first.setUTCDate(first.getUTCDate() - 29);
    try {
      const snapshots = await prisma.dataQualitySnapshot.findMany({
        where: { scopeKey: operationalQualityHistoryScope, snapshotDate: { gte: first, lte: date } },
        orderBy: { snapshotDate: "asc" }, select: { snapshotDate: true, metrics: true },
      });
      return snapshots.map(snapshot => qualityTrendPoint(snapshot, scope));
    } catch (error) {
      if (historyAvailable) console.warn("[operational-quality] Falha ao consultar histórico diário", error);
      return [];
    }
  }

  private assess(now: Date) {
    const day = qualityCalendarDate(now).date.getTime();
    const moment = Date.now();
    if (this.audit?.day === day && this.audit.expires > moment) return this.audit.result;
    const result = this.evaluate(now).catch(error => {
      if (this.audit?.result === result) this.audit = undefined;
      throw error;
    });
    this.audit = { day, expires: moment + 60_000, result };
    return result;
  }

  private async evaluate(now: Date): Promise<Assessment> {
    const [tickets, tasks] = await Promise.all([
      prisma.ticket.findMany({ where: scopedTicketWhere(), select: ticketSelect, orderBy: { updatedAt: "desc" } }),
      prisma.azureWorkItem.findMany({ where: scopedAzureWhere(), select: taskSelect, orderBy: { azureChangedAt: "desc" } }),
    ]);
    const ticketById = new Map(tickets.map(ticket => [ticket.movideskId, ticket]));
    const taskById = new Map(tasks.map(task => [task.id, task]));
    const ticketByTask = new Map<number, Ticket[]>();
    const primaryTasks = new Map<number, Task[]>();
    const relatedTasks = new Map<number, Task[]>();
    for (const ticket of tickets) {
      if (ticket.taskNumber) ticketByTask.set(ticket.taskNumber, [...(ticketByTask.get(ticket.taskNumber) ?? []), ticket]);
    }
    for (const task of tasks) {
      if (task.movideskTicket) primaryTasks.set(task.movideskTicket, [...(primaryTasks.get(task.movideskTicket) ?? []), task]);
      for (const id of new Set(ticketIdsForTask(task))) relatedTasks.set(id, [...(relatedTasks.get(id) ?? []), task]);
    }

    const unmatchedIds = [...ticketByTask.keys()].filter(id => !taskById.has(id)
      && ticketByTask.get(id)?.some(qualityTicketOpen));
    const openTicketIds = tickets.filter(qualityTicketOpen).map(ticket => ticket.movideskId);
    // A consulta de existência retorna somente IDs para impedir alertas sobre itens fora da carteira.
    const [knownTasks, surveys] = await Promise.all([
      unmatchedIds.length ? prisma.azureWorkItem.findMany({ where: { id: { in: unmatchedIds } }, select: { id: true } }) : [],
      openTicketIds.length ? prisma.movideskSurveyResponse.findMany({
        where: { ticketId: { in: openTicketIds }, type: 2, value: { gte: 1, lte: 5 }, responseDate: { lte: now } },
        orderBy: [{ ticketId: "asc" }, { responseDate: "desc" }, { id: "desc" }], distinct: ["ticketId"],
        select: { ticketId: true, value: true, commentary: true },
      }) : [],
    ]);
    const knownIds = new Set([...taskById.keys(), ...knownTasks.map(item => item.id)]);
    const surveyByTicket = new Map(surveys.map(survey => [survey.ticketId, survey]));
    const catalog = buildServiceCatalog(tickets);
    const coverage: Assessment["coverage"] = [];
    const occurrences = Object.fromEntries(qualityIssues.map(issue => [issue, []])) as unknown as Occurrences;

    for (const ticket of tickets) {
      const open = qualityTicketOpen(ticket);
      if (!open && !qualityTicketFinalized(ticket)) continue;
      const candidates = (primaryTasks.get(ticket.movideskId) ?? []).filter(task => !isQualitySupportTask(task)
        && (qualityTaskActive(task.state) || qualityTaskCompleted(task.state)));
      const task = ticket.taskNumber ? taskById.get(ticket.taskNumber) : candidates.length === 1 ? candidates[0] : undefined;
      const development = task && !isQualitySupportTask(task) ? task : undefined;
      const selectedTask = ticketSample(ticket, task, now);
      const dimensions = qualityDimensions({
        clients: [ticket.client], users: [ticket.owner],
        types: [task?.workItemType, ticket.taskType, ...(relatedTasks.get(ticket.movideskId) ?? []).map(item => item.workItemType)],
      });
      const add = (issue: WeeklyQualityIssue, evidence: string, details?: Partial<Sample>) =>
        occurrences[issue].push({ ...selectedTask, ...details, dimensions, evidence });

      if (development && !open && linkedTaskIsActive(ticket, development)
        && hasExclusiveTicketFlow(development, ticket, ticketByTask.get(development.id) ?? [])) {
        add("ticketClosedTaskOpen", `Atendimento ${ticket.status} e Tarefa #${development.id} em ${development.state}.`);
      }
      if (development && (open || qualityTaskActive(development.state))
        && (qualityTaskActive(development.state) || qualityTaskCompleted(development.state))) {
        const expected = resolveSimerClient(ticket.client);
        const clients = [development.client, ...splitValues(development.participantClients)].filter((client): client is string => Boolean(client?.trim()));
        if (expected && clients.length && clients.every(client => resolveSimerClient(client))
          && !clients.some(client => qualityClientKey(client) === qualityClientKey(expected))) {
          add("clientMismatch", `Atendimento de ${expected}. Clientes no Azure: ${clients.join("; ")}.`);
        }
      }
      if (!open) continue;

      if (ticket.taskNumber && !knownIds.has(ticket.taskNumber)) {
        add("danglingTaskTickets", `A referência #${ticket.taskNumber} consta no Movidesk e está ausente da base Azure sincronizada do Hub.`);
      }
      if (!ticket.taskNumber && candidates.length > 1) {
        const active = candidates.filter(item => qualityTaskActive(item.state));
        const conflicting = active.filter(item => active.some(other => other.id !== item.id && norm(other.workItemType) === norm(item.workItemType)));
        if (conflicting.length) add("duplicatedMovideskLinks", `Vínculos principais ativos do mesmo tipo: ${conflicting.map(item => `#${item.id}`).join(", ")}.`);
      }

      if (development && qualityTaskCompleted(development.state) && !qualityTicketIsWaiting(ticket)) {
        if (hasQualityDeliveryVersion(development.deliveredVersion)) {
          add("ticketOpenTaskFinished", `Tarefa #${development.id} concluída com versão ${development.deliveredVersion}, enquanto o atendimento está ${ticket.status}.`);
        } else if (norm(development.workItemType) === "correcao clientes") {
          add("ticketOpenTaskWithoutDelivery", `Correção #${development.id} concluída sem versão de entrega preenchida no Azure.`);
        }
      }

      const dueAt = overdueQualityFirstResponse(ticket, now);
      if (dueAt) add("firstResponseOverdue", "O prazo de primeira resposta do Movidesk venceu sem resposta registrada.", { firstResponseDueAt: dueAt });
      if (hasOverdueCustomerReturn(ticket, now)) add("awaitingReturnOverdue", "O status atual aguarda retorno do cliente e a última movimentação ocorreu há pelo menos 72 horas.");
      const history = qualityRecordedHistory(ticket, now);
      if (history.reopenCount > 0) add("reopenedTickets", "O histórico do Movidesk registra reabertura e o atendimento segue ativo.", history);
      if (history.ownerHandoffs >= 3) add("excessiveOwnerHandoffs", `${history.ownerHandoffs} trocas entre responsáveis distintos no histórico.`, history);
      const survey = surveyByTicket.get(ticket.movideskId);
      if (ticket.ticketType !== 1 && survey?.value && survey.value <= 2) add("lowSatisfaction", `Última avaliação válida do Movidesk: ${survey.value} de 5.`, {
        satisfactionScore: survey.value, satisfactionComment: survey.commentary,
      });
      const category = norm(ticket.category);
      const checks = [hasQualityField(ticket.category, "category"), servicePath(ticket).length > 0];
      if (category === "problema") checks.push(hasQualityField(ticket.cause, "cause"));
      if (category === "duvida") checks.push(hasQualityField(ticket.reason, "reason"));
      coverage.push({ sample: selectedTask, dimensions, filled: checks.filter(Boolean).length, total: checks.length });
      if (!hasQualityField(ticket.category, "category")) add("withoutCategory", "O campo Categoria está vazio ou marcado como não informado.");
      if (category === "problema" && !hasQualityField(ticket.cause, "cause")) add("problemWithoutCause", "Categoria Problema com campo Causa vazio.");
      if (category === "duvida" && !hasQualityField(ticket.reason, "reason")) add("doubtWithoutReason", "Categoria Dúvida com campo Motivo vazio.");
      const classificationReview = reviewTicketClassification(ticket);
      if (classificationReview) add("suspectedClassification", classificationReview.reason, { classificationReview });
      const path = servicePath(ticket);
      if (!path.length) add("withoutService", "O campo Serviço e os níveis da hierarquia estão vazios.");
      else if (genericService(path)) add("genericSimerService", `A hierarquia termina em uma categoria genérica: ${path.join(" » ")}.`);
      else {
        const serviceSuggestion = suggestSimerService({ ...ticket, currentService: ticket.service }, catalog);
        if (serviceSuggestion?.confidence === "HIGH" && norm(path.at(-1)) !== norm(serviceSuggestion.service)
          && norm(ticket.subject).includes(norm(serviceSuggestion.service))) {
          add("suspectedServiceMismatch", `Serviço atual: ${path.join(" » ")}. Sugestão: ${serviceSuggestion.path}.`, { serviceSuggestion });
        }
      }
    }

    for (const task of tasks) {
      const linked = [...new Set([
        ...(ticketByTask.get(task.id) ?? []),
        ...ticketIdsForTask(task).flatMap(id => { const ticket = ticketById.get(id); return ticket ? [ticket] : []; }),
      ])];
      const representative = linked.find(ticket => ticket.movideskId === task.movideskTicket) ?? linked[0];
      const sample: Sample = {
        ...task, source: "AZURE", taskNumber: task.id, movideskTicket: representative?.movideskId ?? null,
      };
      const dimensions = qualityDimensions({
        clients: [task.client, ...splitValues(task.participantClients), ...linked.map(ticket => ticket.client)],
        users: [task.createdByName, task.assignedToName], types: [task.workItemType],
      });
      const add = (issue: QualityIssue, evidence: string) => occurrences[issue].push({ ...sample, dimensions, evidence });
      if (qualityTaskCompleted(task.state) && norm(task.workItemType) === "correcao clientes" && !hasQualityDeliveryVersion(task.deliveredVersion)
        && !linked.some(qualityTicketOpen)) {
        add("completedWithoutVersion", "Correção concluída sem versão de entrega registrada e sem atendimento ativo identificado.");
      }
      if (!qualityTaskActive(task.state) || !representative) continue;
      if (!isQualitySupportTask(task) && hasQualityDeliveryVersion(task.deliveredVersion)) {
        add("activeTaskWithVersion", `Versão ${task.deliveredVersion} registrada no Azure, com estado atual ${task.state}.`);
      }
      const primaryTicket = task.movideskTicket ? ticketById.get(task.movideskTicket) : undefined;
      const otherSupport = primaryTicket?.taskNumber && primaryTicket.taskNumber !== task.id
        ? taskById.get(primaryTicket.taskNumber) : undefined;
      if (primaryTicket && qualityTicketOpen(primaryTicket) && isQualitySupportTask(task) && otherSupport
        && isQualitySupportTask(otherSupport) && qualityTaskActive(otherSupport.state)) {
        add("supportLinkDivergence", `APOIO #${task.id} aponta para o atendimento #${primaryTicket.movideskId}, que registra o APOIO ativo #${otherSupport.id}.`);
      }
    }
    return { occurrences, coverage };
  }
}

export const dataQualityService = new DataQualityService();

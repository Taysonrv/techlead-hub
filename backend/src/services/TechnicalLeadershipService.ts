import { isClosed, statusAuthor } from "../domain/SupportIndicators";
import { movideskPosition } from "./SupportIndicatorsService";
import { backlogSpans, canceled, day, isReopening, norm, resolutionDate, supportMetrics, terminal } from "../domain/SupportMetrics";
import { linkedTaskIsActive } from "../domain/OperationalQualityEvidence";
import { scopedTicketWhere, scopedAzureWhere } from "../domain/OperationalScope";
import { prisma } from "../database/prisma";
import type { Prisma } from "@prisma/client";
import { PRODUCTION_CLIENTS, SUPPORT_ANALYSTS, OPERATIONAL_SCOPE_START, coordinationAzureScope, coordinationTicketScope } from "../domain/OperationalScope";
import { OPERATIONAL_AGING, daysBefore, hoursBefore, isOperationalTicketFinalized, isOperationalTicketOpen, isTerminalWorkItemState, normalizeOperationalText, ticketLastMovement, workItemLastMovement } from "../domain/OperationalLifecycleRules";
import { classifyLeadershipSla, inclusiveCalendarDays, TECHNICAL_LEADERSHIP_AUDIT_SIGNALS, TECHNICAL_LEADERSHIP_THRESHOLDS, leadershipAuditConfidence, recurrenceAction, recurrenceConfidence, recurrenceGapConfidence, recurrenceGapImpact, recurrencePattern, recurrenceReading, recurrenceReadingAction, recurrenceTrend, volumeGapImpact } from "../domain/TechnicalLeadershipRules";

const technicalLeadershipCache = new Map<string, { expiresAt: number; value: unknown }>();

export type TechnicalLeadershipParams = {
  client?: string | null;
  user?: string | null;
  days?: number | null;
  startDate?: string | null;
  endDate?: string | null;
};

export class TechnicalLeadershipService {
  public async analyze(params: {
    client?: string | null;
    user?: string | null;
    days?: number | null;
    startDate?: string | null;
    endDate?: string | null;
  } = {}) {
    const cacheKey = JSON.stringify(params);
    const cached = technicalLeadershipCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (technicalLeadershipCache.size > 30) technicalLeadershipCache.clear();

    const requestedDays = Math.min(Math.max(params.days ?? 30, 1), 3660);
    const now = new Date();
    const parsedStart = params.startDate ? new Date(`${params.startDate}T00:00:00-03:00`) : null;
    const parsedEnd = params.endDate ? new Date(`${params.endDate}T23:59:59.999-03:00`) : null;
    const customRange = Boolean(parsedStart && parsedEnd && !Number.isNaN(parsedStart.getTime()) && !Number.isNaN(parsedEnd.getTime()) && parsedStart <= parsedEnd);
    const periodStart = customRange ? parsedStart! : new Date(now.getTime() - requestedDays * 86400000);
    const periodEnd = customRange ? parsedEnd! : now;
    const days = customRange ? inclusiveCalendarDays(periodStart, periodEnd) : requestedDays;
    const previousStart = new Date(periodStart);
    previousStart.setDate(previousStart.getDate() - days);
    const stale3d = hoursBefore(now, OPERATIONAL_AGING.ticketStaleHours);
    const stale5d = daysBefore(now, OPERATIONAL_AGING.pausedTicketDays);
    const stale7d = daysBefore(now, OPERATIONAL_AGING.newTicketDays);
    const stale30d = new Date(now.getTime() - 30 * 86400000);
    const normalize = normalizeOperationalText;
    // Wrapper de um argumento evita que Array.filter repasse index/array
    // para o segundo parâmetro opcional de isOperationalTicketOpen.
    const openTicket = (ticket: { baseStatus: string | null; status: string }) =>
      isOperationalTicketOpen(ticket);
    const finalizedTicket = (ticket: { baseStatus: string | null; status: string }) =>
      isOperationalTicketFinalized(ticket);
    const terminalTask = isTerminalWorkItemState;
    const { position } = await movideskPosition();
    const ticketWhere: Prisma.TicketWhereInput = {
      AND: [
        coordinationTicketScope(),
        ...(position ? [{ createdDate: { lte: position } }] : []),
        { isDeleted: false },
        ...(params.client ? [{ client: { equals: params.client, mode: "insensitive" as const } }] : []),
        ...(params.user ? [{ owner: { equals: params.user, mode: "insensitive" as const } }] : []),
      ],
    };
    const ticketRows = await prisma.ticket.findMany({
      where: scopedTicketWhere(ticketWhere),
      orderBy: [{ lastUpdate: "desc" }, { createdDate: "desc" }],
      select: {
        id: true, movideskId: true, subject: true, category: true, cause: true, reason: true, urgency: true,
        status: true, baseStatus: true, client: true, owner: true, service: true,
        serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
        createdDate: true, dueDate: true, lastUpdate: true, lastActionDate: true,
        resolvedDate: true, closedDate: true, canceledDate: true, reopenedDate: true, firstResponseDate: true,
        contact: true, resolvedInFirstCall: true, lifetimeMinutes: true, stoppedMinutes: true,
        slaSolutionDueDate: true, slaResponseDueDate: true, slaRealResponseDate: true,
        statusHistories: {
          where: { changedDate: { lte: position ?? now } },
          select: { id: true, changedDate: true, status: true, justification: true },
          orderBy: [{ changedDate: "asc" }, { id: "asc" }],
        },
        taskNumber: true, taskStatus: true, solutionSlaIndicator: true, responseSlaIndicator: true,
      },
    });
    // Não carregar históricos nos detalhes retornados ao usuário.
    const tickets = ticketRows.map(({ statusHistories, ...ticket }) => ({
      ...ticket, metrics: supportMetrics(ticket),
      reopenings: statusHistories.flatMap((e, i) =>
        e.changedDate && e.changedDate <= now && isReopening(norm(statusHistories[i - 1]?.status), norm(e.status))
          ? [e.changedDate] : []),
    }));
    const ticketIds = tickets.map((ticket) => ticket.movideskId);
    const taskIds = tickets.map((ticket) => ticket.taskNumber).filter((id): id is number => id !== null);
    const tasks = await prisma.azureWorkItem.findMany({
      where: scopedAzureWhere({
        OR: [
          // Sem filtro, considera o portfólio SIMER da Coordenação. Com Cliente/Analista,
          // restringe o Azure às evidências vinculadas aos tickets já filtrados para
          // impedir que cards de Tasks ignorem o recorte selecionado na tela.
          ...(!params.client && !params.user ? [coordinationAzureScope()] : []),
          ...(taskIds.length ? [{ id: { in: taskIds } }] : []),
          ...(ticketIds.length ? [{ movideskTicket: { in: ticketIds } }] : []),
        ],
      }),
      orderBy: [{ azureChangedAt: "desc" }, { id: "desc" }],
      take: 5000,
      select: {
        id: true, workItemType: true, title: true, state: true, client: true, module: true,
        createdByName: true, assignedToName: true, criticality: true, prioritized: true,
        blockedProcess: true, movideskTicket: true, registeredVersion: true, deliveredVersion: true,
        azureCreatedAt: true, azureChangedAt: true, remoteUrl: true,
      },
    });
    const openTickets = tickets.filter(openTicket);
    const openTasks = tasks.filter((task) => !terminalTask(task.state));
    const movement = (ticket: (typeof tickets)[number]) => ticketLastMovement(ticket) ?? ticket.createdDate;
    const newTooLong = openTickets.filter((ticket) => /novo|new/.test(normalize(ticket.status)) && ticket.createdDate < stale7d);
    const pausedTooLong = openTickets.filter((ticket) => /paus|parad|stopped/.test(normalize(ticket.status)) && movement(ticket) < stale5d);
    const noMovement = openTickets.filter((ticket) => movement(ticket) < stale3d);
    // Prazo operacional (dueDate) e violação de SLA são sinais distintos.
    // Mantê-los separados evita comparar o card "Prazos vencidos" da Coordenação
    // com um indicador híbrido de prazo + SLA na Liderança Técnica.
    const overdue = openTickets.filter((ticket) => Boolean(ticket.dueDate && ticket.dueDate < now));
    const slaViolated = openTickets.filter((ticket) => classifyLeadershipSla(ticket.solutionSlaIndicator) === "outside");
    const riskOverdue = openTickets.filter((ticket) => overdue.includes(ticket) || slaViolated.includes(ticket));
    const slaSoon = openTickets.filter((ticket) => ticket.dueDate && ticket.dueDate >= now && ticket.dueDate <= new Date(now.getTime() + 86400000));
    const blocked = openTasks.filter((task) => task.blockedProcess);
    const taskStale = openTasks.filter((task) => (workItemLastMovement(task) ?? now) < daysBefore(now, OPERATIONAL_AGING.workItemStaleDays));
    const unassigned = openTasks.filter((task) => !task.assignedToName?.trim());
    const ticketByTask = new Map(tickets.filter((t) => t.taskNumber).map((t) => [t.taskNumber!, t]));
    const taskById = new Map(tasks.map((task) => [task.id, task]));
    const taskByTicket = new Map(tasks.filter((t) => t.movideskTicket).map((t) => [t.movideskTicket!, t]));
    const linkedTask = (ticket: (typeof tickets)[number]) => (ticket.taskNumber ? taskById.get(ticket.taskNumber) : undefined) ?? taskByTicket.get(ticket.movideskId);
    const closedTicketActiveTask = tickets.filter(ticket => {
      const task = linkedTask(ticket);
      return finalizedTicket(ticket) && task && linkedTaskIsActive(ticket, task);
    });
    const openTicketFinishedTask = openTickets.filter((ticket) => linkedTask(ticket) && terminalTask(linkedTask(ticket)!.state));

    const periodTickets = tickets.filter((ticket) => ticket.createdDate >= periodStart && ticket.createdDate <= periodEnd);
    const emptyClassification = (value: string | null | undefined) => {
      const normalized = normalize(value);
      return !normalized || ["outros", "outro", "-", "nao informado", "em branco"].includes(normalized);
    };
    // Causa é dimensão exclusiva de Problema; Motivo é dimensão exclusiva de Dúvida.
    // As demais categorias não devem ser marcadas como inconsistentes apenas por não possuírem Causa/Motivo.
    const classificationAudit = periodTickets.filter((ticket) => {
      const category = normalize(ticket.category);
      if (emptyClassification(ticket.category)) return true;
      if (/^problema$/.test(category)) return emptyClassification(ticket.cause);
      if (/^duvida$/.test(category)) return emptyClassification(ticket.reason);
      return false;
    });
    const auditSignal = <T,>(ticket: T, key: keyof typeof TECHNICAL_LEADERSHIP_AUDIT_SIGNALS) => {
      const rule = TECHNICAL_LEADERSHIP_AUDIT_SIGNALS[key];
      return { ticket, reason: rule.reason, score: rule.weight, source: rule.source };
    };
    const auditSignals = [
      ...classificationAudit.map((ticket) => auditSignal(ticket, "CLASSIFICATION_DIVERGENCE")),
      ...noMovement.map((ticket) => auditSignal(ticket, "NO_MOVEMENT")),
      ...riskOverdue.map((ticket) => auditSignal(ticket, "DEADLINE_OR_SLA")),
      ...closedTicketActiveTask.map((ticket) => auditSignal(ticket, "CLOSED_TICKET_ACTIVE_TASK")),
      ...openTicketFinishedTask.map((ticket) => auditSignal(ticket, "OPEN_TICKET_FINISHED_TASK")),
    ];
    const auditMap = new Map<number, { ticket: (typeof tickets)[number]; reasons: string[]; sources: Set<string>; score: number }>();
    auditSignals.forEach(({ ticket, reason, score, source }) => {
      const current = auditMap.get(ticket.id) ?? { ticket, reasons: [], sources: new Set<string>(), score: 0 };
      if (!current.reasons.includes(reason)) current.reasons.push(reason);
      current.sources.add(source);
      current.score += score;
      auditMap.set(ticket.id, current);
    });
    const auditSample = [...auditMap.values()]
      .sort((a, b) => b.score - a.score || b.reasons.length - a.reasons.length)
      .slice(0, 15)
      .map(({ ticket, reasons, sources, score }) => ({
        ...ticket, classificationReason: ticket.reason, reason: reasons[0], reasons, evidenceCount: reasons.length, sources: [...sources], auditScore: score,
        confidence: leadershipAuditConfidence({ sources, evidenceCount: reasons.length }),
      }));

    const recurrenceKey = (ticket: (typeof tickets)[number]) => {
      const generic = new Set(["simer", "siagri simer", "atendimento ao cliente", "outros", "outro", "nao informado", "sem classificacao"]);
      const candidates = [ticket.serviceThirdLevel, ticket.serviceSecondLevel, ticket.serviceFirstLevel, ticket.service, ticket.category]
        .map((value) => normalize(value))
        .filter((value) => value.length >= 4 && !generic.has(value));
      return candidates[0] ?? "sem classificacao";
    };
    const currentTickets = periodTickets;
    const previousTickets = tickets.filter((ticket) => ticket.createdDate >= previousStart && ticket.createdDate < periodStart);
    const aggregate = (items: typeof tickets) => {
      const map = new Map<string, { count: number; clients: Set<string>; analysts: Set<string>; examples: typeof tickets }>();
      items.forEach((ticket) => {
        const key = recurrenceKey(ticket);
        const entry = map.get(key) ?? { count: 0, clients: new Set<string>(), analysts: new Set<string>(), examples: [] };
        entry.count += 1;
        if (ticket.client) entry.clients.add(ticket.client);
        if (ticket.owner) entry.analysts.add(ticket.owner);
        entry.examples.push(ticket);
        map.set(key, entry);
      });
      return map;
    };
    const currentAgg = aggregate(currentTickets);
    const previousAgg = aggregate(previousTickets);
    const recurrences = [...currentAgg.entries()]
      .filter(([topic, value]) => topic !== "sem classificacao" && value.count >= TECHNICAL_LEADERSHIP_THRESHOLDS.recurrenceMinimum)
      .map(([topic, value]) => {
        const previous = previousAgg.get(topic)?.count ?? 0;
        const changePct = previous > 0 ? Math.round(((value.count - previous) / previous) * 100) : null;
        const action = recurrenceAction({
          count: value.count,
          clientCount: value.clients.size,
          analystCount: value.analysts.size,
        });
        const linkedExamples = value.examples.filter((ticket) => Boolean(linkedTask(ticket))).length;
        const confidence = recurrenceConfidence({ count: value.count, clientCount: value.clients.size, analystCount: value.analysts.size });
        const clientCounts = new Map<string, number>(); value.examples.forEach((ticket) => { if (ticket.client) clientCounts.set(ticket.client, (clientCounts.get(ticket.client) ?? 0) + 1); });
        const topClient = [...clientCounts.entries()].sort((a,b) => b[1]-a[1])[0] ?? null;
        const modules = value.examples.map((ticket) => linkedTask(ticket)?.module).filter((module): module is string => Boolean(module?.trim()));
        const moduleCounts = new Map<string, number>(); modules.forEach((module) => moduleCounts.set(module, (moduleCounts.get(module) ?? 0) + 1));
        const topModule = [...moduleCounts.entries()].sort((a,b) => b[1]-a[1])[0] ?? null;
        const trend = recurrenceTrend({ current: value.count, previous });
        const identifiedClientTickets = [...clientCounts.values()].reduce((total, count) => total + count, 0);
        const clientSharePct = topClient && identifiedClientTickets
          ? Math.round(topClient[1] / identifiedClientTickets * 100)
          : 0;
        const pattern = recurrencePattern({ clientCount: value.clients.size, topClientSharePct: clientSharePct });
        const reading = recurrenceReading({ trend, pattern });
        return { topic, count: value.count, previous, changePct, trend, reading, clients: [...value.clients], analysts: [...value.analysts], action: recurrenceReadingAction(reading, action), examples: value.examples.slice(0, 50), linkedExamples, confidence,
          concentration: { topClient: topClient?.[0] ?? null, topClientCount: topClient?.[1] ?? 0, topModule: topModule?.[0] ?? null, topModuleCount: topModule?.[1] ?? 0, clientSharePct, pattern }
        };
      }).sort((a, b) => b.count - a.count).slice(0, 12);

    const analystDevelopment = SUPPORT_ANALYSTS.map((analyst) => {
      const analystTickets = currentTickets.filter((ticket) => normalize(ticket.owner) === normalize(analyst));
      const stale = analystTickets.filter((ticket) => openTicket(ticket) && movement(ticket) < stale3d).length;
      const themes = [...aggregate(analystTickets).entries()].filter(([topic]) => topic !== "sem classificacao").sort((a, b) => b[1].count - a[1].count).slice(0, 3)
        .map(([topic, value]) => ({ topic, count: value.count }));
      const linked = analystTickets.map(linkedTask).filter((task): task is NonNullable<ReturnType<typeof linkedTask>> => Boolean(task));
      const blockedTasks = linked.filter((task) => Boolean(task.blockedProcess)).length;
      const finishedTasks = linked.filter((task) => terminalTask(task.state)).length;
      return { analyst, tickets: analystTickets.length, stale, themes, linkedTasks: linked.length, blockedTasks, finishedTasks, examples: analystTickets.slice(0, 100) };
    }).filter((item) => item.tickets > 0 || item.stale > 0);

    const gaps = [
      ...recurrences.filter((item) => item.count >= TECHNICAL_LEADERSHIP_THRESHOLDS.recurrenceGapMinimum).slice(0, 6).map((item, index) => {
        const linked = item.examples.map((ticket) => ({ ticket, task: linkedTask(ticket) })).filter((entry) => Boolean(entry.task));
        const blockedLinked = linked.filter((entry) => Boolean(entry.task?.blockedProcess)).length;
        const deliveredLinked = linked.filter((entry) => Boolean(entry.task?.deliveredVersion?.trim())).length;
        const confidence = recurrenceGapConfidence({ recurrenceConfidence: item.confidence, azureLinked: linked.length });
        return {
          id: `GAP-R${String(index + 1).padStart(2, "0")}`, type: "Recorrência", title: item.topic,
          evidence: `${item.count} tickets em ${days} dias · ${linked.length} exemplo(s) vinculados ao Azure${blockedLinked ? ` · ${blockedLinked} bloqueado(s)` : ""}${deliveredLinked ? ` · ${deliveredLinked} com versão entregue` : ""}`,
          impact: recurrenceGapImpact(item.count, confidence),
          action: item.action, status: confidence === "Baixa" ? "Validar evidências" : "Identificado",
          confidence, ticketCount: item.count, azureLinked: linked.length, blockedLinked, deliveredLinked,
          examples: item.examples.slice(0, 25), tasks: linked.map((entry) => entry.task).filter(Boolean).slice(0, 25),
        };
      }),
      ...(blocked.length ? [{
        id: "GAP-B01", type: "Fluxo", title: "Work Items bloqueados",
        evidence: `${blocked.length} item(ns) Azure ativo(s) bloqueado(s) · ${blocked.filter((task) => Boolean(task.movideskTicket || ticketByTask.has(task.id))).length} com vínculo de atendimento identificado`,
        impact: volumeGapImpact(blocked.length, TECHNICAL_LEADERSHIP_THRESHOLDS.blockedHighImpactMinimum), action: "Revisar impedimentos, responsável e atendimento relacionado antes de escalar para Produto/Desenvolvimento.", status: "Identificado",
        confidence: "Alta", ticketCount: blocked.filter((task) => Boolean(task.movideskTicket || ticketByTask.has(task.id))).length, azureLinked: blocked.length,
        blockedLinked: blocked.length, deliveredLinked: 0, examples: [] as typeof tickets,
      }] : []),
      ...(classificationAudit.length ? [{
        id: "GAP-Q01", type: "Qualidade", title: "Classificações para auditoria",
        evidence: `${classificationAudit.length} ticket(s) com classificação incompleta: Categoria ausente, Causa ausente em Problema ou Motivo ausente em Dúvida; exige revisão humana antes de confirmar o gap`,
        impact: volumeGapImpact(classificationAudit.length, TECHNICAL_LEADERSHIP_THRESHOLDS.classificationHighImpactMinimum), action: "Revisar a amostra priorizada e confirmar somente divergências reais antes de orientar ajustes.", status: "Validar evidências",
        confidence: "Média", ticketCount: classificationAudit.length, azureLinked: classificationAudit.filter((ticket) => Boolean(linkedTask(ticket))).length,
        blockedLinked: 0, deliveredLinked: 0, examples: classificationAudit.slice(0, 3),
      }] : []),
    ];

    const previousWindowComplete = previousStart >= OPERATIONAL_SCOPE_START;
    const previousOpen = previousWindowComplete ? previousTickets.filter(openTicket).length : 0;

    // Indicadores gerenciais equivalentes aos painéis operacionais do Movidesk,
    // calculados sobre a mesma base filtrada da Central de Liderança.
    const inRange = (value: Date | null | undefined) => Boolean(value && value >= periodStart && value <= periodEnd);
    const dateKey = day;
    const dayStarts: Date[] = [];
    const firstDay = new Date(day(periodStart) + "T00:00:00-03:00");
    for (let cursor = +firstDay; cursor <= +periodEnd; cursor += 86400000) dayStarts.push(new Date(cursor));
    const dayBuckets = new Map(dayStarts.map((start) => [dateKey(start), {
      date: dateKey(start), opened: 0, resolved: 0, closed: 0, reopened: 0, pending: 0,
    }]));
    const countEvent = (date: Date | null, key: "opened" | "resolved" | "closed" | "reopened") => {
      if (!inRange(date)) return;
      const bucket = dayBuckets.get(dateKey(date!));
      if (bucket) bucket[key] += 1;
    };
    for (const ticket of tickets) {
      countEvent(ticket.createdDate, "opened");
      countEvent(resolutionDate(ticket), "resolved");
      countEvent(ticket.closedDate, "closed");
      for (const date of ticket.reopenings) countEvent(date, "reopened");
    }

    const dayIndex = (key: string) => Math.max(0, Math.min(dayStarts.length,
      (Date.parse(key + "T00:00:00-03:00") - +firstDay) / 86400000));
    const currentDayIndex = dayIndex(day(now));
    const backlogChanges = new Int32Array(dayStarts.length + 1);
    for (const ticket of ticketRows) {
      const status = norm(ticket.baseStatus || ticket.status);
      for (const span of backlogSpans(ticket.statusHistories, terminal(status) || canceled(status), position ?? now)) {
        const first = dayIndex(span.de);
        const after = span.ate ? dayIndex(span.ate) : currentDayIndex;
        if (after <= first) continue;
        backlogChanges[first] = (backlogChanges[first] ?? 0) + 1;
        backlogChanges[after] = (backlogChanges[after] ?? 0) - 1;
      }
    }
    let historicalBacklog = 0;
    const daySeries = dayStarts.map((start, index) => {
      historicalBacklog += backlogChanges[index] ?? 0;
      const bucket = dayBuckets.get(dateKey(start))!;
      bucket.pending = index >= currentDayIndex ? openTickets.length : historicalBacklog;
      return bucket;
    });

    const resolvedPeriod = tickets.filter((ticket) => inRange(resolutionDate(ticket)));
    // Fechamento automático e fechamento pela equipe não são aceite do cliente.
    // Consultar o autor só da última transição para Fechado, sem enviar o payload ao frontend.
    const lastClosures = ticketRows.flatMap(ticket => {
      if (!isClosed(norm(ticket.baseStatus || ticket.status)) || !inRange(resolutionDate(ticket))) return [];
      const last = ticket.statusHistories.filter(e => isClosed(norm(e.status))).at(-1);
      return last ? [last.id] : [];
    });
    const closures = lastClosures.length ? await prisma.movideskStatusHistory.findMany({
      where: { id: { in: lastClosures } },
      select: { ticketId: true, rawData: true, changedById: true, changedByName: true },
    }) : [];
    const acceptedIds = new Set(closures.filter(e => statusAuthor(e) === "cliente").map(e => e.ticketId));
    const resolutionSla = resolvedPeriod.reduce((acc, ticket) => {
      if (ticket.metrics.solution !== "excluded") acc[ticket.metrics.solution] += 1;
      return acc;
    }, { within: 0, outside: 0, unmeasured: 0 });
    const responsePeriod = currentTickets.filter(ticket => ticket.metrics.response !== "excluded");
    const responseSla = responsePeriod.reduce((acc, ticket) => {
      if (ticket.metrics.response !== "excluded") acc[ticket.metrics.response] += 1;
      return acc;
    }, { within: 0, outside: 0, unmeasured: 0 });

    const reopenedPeriod = tickets.flatMap(ticket =>
      ticket.reopenings.filter(inRange).map(reopenedDate => ({ ...ticket, reopenedDate })));
    const ownerKey = (ticket: (typeof tickets)[number]) => normalize(ticket.owner) || "sem responsavel";
    const currentOwners = [...new Map([...resolvedPeriod, ...responsePeriod, ...reopenedPeriod].map(t =>
      [ownerKey(t), t.owner?.trim() || "Sem responsável"])).values()];
    const byOwner = currentOwners.map((analyst) => {
      const ownedResolved = resolvedPeriod.filter((ticket) => ownerKey(ticket) === normalize(analyst));
      const ownedReopened = reopenedPeriod.filter((ticket) => ownerKey(ticket) === normalize(analyst));
      const accepted = ownedResolved.filter(ticket => acceptedIds.has(ticket.id)).length;
      const within = ownedResolved.filter((ticket) => ticket.metrics.solution === "within").length;
      const outside = ownedResolved.filter((ticket) => ticket.metrics.solution === "outside").length;
      return { analyst, resolved: ownedResolved.length, reopened: ownedReopened.length, accepted, within, outside };
    }).filter((row) => row.resolved || row.reopened);

    const responseByOwner = currentOwners.map((analyst) => {
      const owned = responsePeriod.filter((ticket) => ownerKey(ticket) === normalize(analyst));
      return {
        analyst,
        total: owned.length,
        within: owned.filter((ticket) => ticket.metrics.response === "within").length,
        outside: owned.filter((ticket) => ticket.metrics.response === "outside").length,
        unmeasured: owned.filter((ticket) => ticket.metrics.response === "unmeasured").length,
      };
    }).filter((row) => row.total);

    const ranking = (values: Array<string | null>, fallback: string) => {
      const map = new Map<string, number>();
      values.forEach((value) => { const key = value?.trim() || fallback; map.set(key, (map.get(key) ?? 0) + 1); });
      return [...map.entries()].map(([label, total]) => ({ label, total })).sort((a,b) => b.total - a.total).slice(0, 12);
    };
    const categoryDistribution = ranking(currentTickets.map((ticket) => ticket.category), "Sem categoria");
    const contactDistribution = ranking(currentTickets.map((ticket) => ticket.contact), "Sem contato");
    const clientDistribution = ranking(currentTickets.map((ticket) => ticket.client), "Sem cliente");

    const ageHours = (ticket: (typeof tickets)[number]) => Math.max(0, (now.getTime() - ticket.createdDate.getTime()) / 3600000);
    const aging = [
      { label: "Até 24h", total: openTickets.filter((ticket) => ageHours(ticket) <= 24).length },
      { label: "1–3 dias", total: openTickets.filter((ticket) => ageHours(ticket) > 24 && ageHours(ticket) <= 72).length },
      { label: "4–7 dias", total: openTickets.filter((ticket) => ageHours(ticket) > 72 && ageHours(ticket) <= 168).length },
      { label: "8–15 dias", total: openTickets.filter((ticket) => ageHours(ticket) > 168 && ageHours(ticket) <= 360).length },
      { label: "+15 dias", total: openTickets.filter((ticket) => ageHours(ticket) > 360).length },
    ];
    const reopenedCount = reopenedPeriod.length;
    const fcrBase = resolvedPeriod.filter(t => t.resolvedInFirstCall != null);
    const fcrCount = fcrBase.filter(t => t.resolvedInFirstCall).length;
    const measuredResolution = resolutionSla.within + resolutionSla.outside;
    const measuredResponse = responseSla.within + responseSla.outside;
    const operational = {
      reopenRate: resolvedPeriod.length ? Number((reopenedCount / resolvedPeriod.length * 100).toFixed(1)) : null,
      firstContactResolutionRate: fcrBase.length ? Number((fcrCount / fcrBase.length * 100).toFixed(1)) : null,
      resolutionSlaRate: measuredResolution ? Number((resolutionSla.within / measuredResolution * 100).toFixed(1)) : null,
      responseSlaRate: measuredResponse ? Number((responseSla.within / measuredResponse * 100).toFixed(1)) : null,
      flowBalance: currentTickets.length ? Number(((resolvedPeriod.length - currentTickets.length) / currentTickets.length * 100).toFixed(1)) : null,
      criticalAging: aging.filter((item) => item.label === "+15 dias")[0]?.total ?? 0,
    };
    const analytics = {
      daily: daySeries,
      resolutionSla,
      responseSla,
      byOwner,
      responseByOwner,
      categoryDistribution,
      contactDistribution,
      clientDistribution,
      aging,
      operational,
      samples: {
        opened: currentTickets.slice(0, 100),
        backlog: openTickets.slice(0, 100),
        resolved: resolvedPeriod.slice(0, 100),
        reopened: reopenedPeriod.slice(0, 100),
        responseOutside: responsePeriod.filter((ticket) => ticket.metrics.response === "outside").slice(0, 100),
        resolutionOutside: resolvedPeriod.filter((ticket) => ticket.metrics.solution === "outside").slice(0, 100),
        criticalAging: openTickets.filter((ticket) => ageHours(ticket) > 360).slice(0, 100),
        firstContact: resolvedPeriod.filter((ticket) => ticket.resolvedInFirstCall).slice(0, 100),
        aging: {
          "Até 24h": openTickets.filter((ticket) => ageHours(ticket) <= 24).slice(0, 100),
          "1–3 dias": openTickets.filter((ticket) => ageHours(ticket) > 24 && ageHours(ticket) <= 72).slice(0, 100),
          "4–7 dias": openTickets.filter((ticket) => ageHours(ticket) > 72 && ageHours(ticket) <= 168).slice(0, 100),
          "8–15 dias": openTickets.filter((ticket) => ageHours(ticket) > 168 && ageHours(ticket) <= 360).slice(0, 100),
          "+15 dias": openTickets.filter((ticket) => ageHours(ticket) > 360).slice(0, 100),
        },
        categories: Object.fromEntries(categoryDistribution.map((row) => [row.label, currentTickets.filter((ticket) => (ticket.category?.trim() || "Sem categoria") === row.label).slice(0, 100)])),
        clients: Object.fromEntries(clientDistribution.map((row) => [row.label, currentTickets.filter((ticket) => (ticket.client?.trim() || "Sem cliente") === row.label).slice(0, 100)])),
        contacts: Object.fromEntries(contactDistribution.map((row) => [row.label, currentTickets.filter((ticket) => (ticket.contact?.trim() || "Sem contato") === row.label).slice(0, 100)])),
      },
    };

    const weekly = {
      current: currentTickets.length,
      previous: previousTickets.length,
      changePct: previousWindowComplete && previousTickets.length ? Math.round(((currentTickets.length - previousTickets.length) / previousTickets.length) * 100) : null,
      open: openTickets.length,
      previousOpen,
      overdue: overdue.length,
      paused: pausedTooLong.length,
      stale: noMovement.length,
      blocked: blocked.length,
    };
    const recommendations = [
      ...(riskOverdue.length ? [`Priorizar revisão de ${riskOverdue.length} atendimento(s) com prazo vencido ou SLA de solução violado.`] : []),
      ...(newTooLong.length ? [`Direcionar ${newTooLong.length} atendimento(s) ainda como Novo há mais de 7 dias.`] : []),
      ...(pausedTooLong.length ? [`Revisar motivo e próximo passo de ${pausedTooLong.length} atendimento(s) pausado(s) há mais de 5 dias.`] : []),
      ...(classificationAudit.length ? [`Auditar a amostra semanal de ${Math.min(10, auditSample.length)} ticket(s) com maior sinal de inconsistência.`] : []),
      ...(recurrences.length ? [`Avaliar ${recurrences.length} tema(s) recorrente(s) para treinamento ou atuação de causa raiz.`] : []),
      ...(blocked.length ? [`Atuar sobre ${blocked.length} Work Item(s) bloqueado(s) com as áreas responsáveis.`] : []),
    ].slice(0, 6);

    const result = {
      generatedAt: now,
      coverage: { ticketsLoaded: tickets.length, tasksLoaded: tasks.length, ticketLimitReached: tickets.length >= 5000, taskLimitReached: tasks.length >= 5000 },
      periodDays: days,
      periodStart,
      periodEnd,
      radar: {
        newTooLong: newTooLong.length, pausedTooLong: pausedTooLong.length, noMovement: noMovement.length,
        slaOverdue: riskOverdue.length, overdue: overdue.length, slaViolated: slaViolated.length, slaSoon: slaSoon.length, blocked: blocked.length,
        taskStale: taskStale.length, unassigned: unassigned.length,
        closedTicketActiveTask: closedTicketActiveTask.length, openTicketFinishedTask: openTicketFinishedTask.length,
      },
      radarSamples: {
        newTooLong: newTooLong.slice(0, 50), pausedTooLong: pausedTooLong.slice(0, 50), noMovement: noMovement.slice(0, 50),
        slaOverdue: riskOverdue.slice(0, 50), overdue: overdue.slice(0, 50), slaViolated: slaViolated.slice(0, 50), slaSoon: slaSoon.slice(0, 50),
        closedTicketActiveTask: closedTicketActiveTask.slice(0, 50), openTicketFinishedTask: openTicketFinishedTask.slice(0, 50),
        blocked: blocked.slice(0, 50), taskStale: taskStale.slice(0, 50), unassigned: unassigned.slice(0, 50),
      },
      audit: { candidates: new Set([...classificationAudit, ...noMovement, ...riskOverdue, ...closedTicketActiveTask, ...openTicketFinishedTask].map((ticket) => ticket.id)).size, sample: auditSample },
      recurrences,
      gaps,
      development: analystDevelopment,
      weekly,
      analytics,
      recommendations,
      filters: { clients: [...PRODUCTION_CLIENTS], users: [...SUPPORT_ANALYSTS] },
    };
    technicalLeadershipCache.set(cacheKey, { expiresAt: Date.now() + 30_000, value: result });
    return result;
  }


}

import { createHash } from "node:crypto";
import { scopedTicketWhere, scopedAzureWhere } from "../domain/OperationalScope";
import { prisma } from "../database/prisma";
import type { Prisma } from "@prisma/client";
import { SIMER_CLIENTS, SUPPORT_ANALYSTS, ticketOperationalScope, azureOperationalScope } from "../domain/OperationalScope";
import { analyzeMovideskIndicators } from "./MovideskPayloadAnalytics";
import { reviewTicketClassification } from "./TicketClassificationReview";
import { SIMER_SERVICE_CATALOG, suggestSimerService, type SimerServiceCatalogItem } from "../domain/SimerServiceCatalog";
import { OPEN_TICKET_BASE_STATES, OPERATIONAL_AGING, hoursBefore, isOperationalTicketOpen, isTerminalWorkItemState, normalizeOperationalText, ticketLastRecordedMovement } from "../domain/OperationalLifecycleRules";
import { groupWeeklyQualityItems, weeklyQualityIssues } from "../domain/WeeklyQualityRules";

const dataQualityCache = new Map<string, { expiresAt: number; value: unknown }>();

export type DataQualityParams = {
  type?: string | null;
  client?: string | null;
  user?: string | null;
  issue?: string | null;
  search?: string | null;
  exportAll?: boolean;
};

export class DataQualityService {
  public async analyze(params: DataQualityParams = {}) {
    const cacheKey = JSON.stringify(params);
    const cached = dataQualityCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (dataQualityCache.size > 40) dataQualityCache.clear();
    const assessed = await this.evaluate(params);
    if (assessed.kind === "overview") {
      dataQualityCache.set(cacheKey, { expiresAt: Date.now() + 120_000, value: assessed.result });
      return assessed.result;
    }

    const { result, occurrences, types, clients, users } = assessed;
    const issue = params.issue;
    type Sample = (typeof occurrences)[keyof typeof occurrences][number];
    const rows = issue
      ? (Object.hasOwn(occurrences, issue) ? occurrences[issue as keyof typeof occurrences] : [])
      : [...new Map(
        weeklyQualityIssues.flatMap<Sample>(key => occurrences[key]).map(row => [`${row.source}:${row.id}`, row] as const),
      ).values()];
    const trendFilterKey = JSON.stringify({ types: [...types].sort(), clients: [...clients].sort(), users: [...users].sort() });
    const trendScopeKey = trendFilterKey === JSON.stringify({ types: [], clients: [], users: [] })
      ? "SIMER_SUPPORT"
      : `SIMER_${createHash("sha256").update(trendFilterKey).digest("hex").slice(0, 64)}`;
    if (!params.search && !params.exportAll) {
      const snapshotDate = new Date();
      snapshotDate.setUTCHours(0, 0, 0, 0);
      await prisma.dataQualitySnapshot.upsert({
        where: { scopeKey_snapshotDate: { scopeKey: trendScopeKey, snapshotDate } },
        create: { scopeKey: trendScopeKey, snapshotDate, metrics: result.summary },
        update: { metrics: result.summary },
      });
    }
    const snapshots = await prisma.dataQualitySnapshot.findMany({
      where: { scopeKey: trendScopeKey },
      orderBy: { snapshotDate: "desc" },
      take: 30,
      select: { snapshotDate: true, metrics: true },
    });
    const criticalKeys = ["ticketClosedTaskOpen", "ticketOpenTaskFinished", "ticketOpenTaskWithoutDelivery", "danglingTaskTickets"];
    const trend = snapshots.reverse().map(snapshot => {
      const metrics = (snapshot.metrics ?? {}) as Record<string, unknown>;
      const total = coordinationMetricKeysForTrend.reduce((sum, key) => sum + Number(metrics[key] ?? 0), 0);
      const critical = criticalKeys.reduce((sum, key) => sum + Number(metrics[key] ?? 0), 0);
      return { date: snapshot.snapshotDate.toISOString(), total, critical };
    });
    const response = { ...result, samples: params.exportAll ? rows : rows.slice(0, 100), samplesTotal: rows.length, trend };
    dataQualityCache.set(cacheKey, { expiresAt: Date.now() + 120_000, value: response });
    return response;
  }

  public async weeklyReviewItems(now = new Date()) {
    const assessed = await this.evaluate({}, now);
    return assessed.kind === "quality" ? groupWeeklyQualityItems(assessed.occurrences) : [];
  }

  private async evaluate(params: DataQualityParams, now = new Date()) {
    const multi = (value?: string | null) => (value ?? "").split("|||").map((item) => item.trim()).filter(Boolean);
    const types = multi(params.type);
    const clients = multi(params.client);
    const users = multi(params.user);

    const [baseTickets, allTicketLinks] = await Promise.all([
      prisma.ticket.findMany({
      where: scopedTicketWhere({
        AND: [
          ticketOperationalScope(),
          ...(clients.length ? [{ client: { in: clients, mode: "insensitive" as const } }] : []),
          ...(users.length ? [{ owner: { in: users, mode: "insensitive" as const } }] : []),
          ...(params.search ? [{ OR: [
            { subject: { contains: params.search, mode: "insensitive" as const } },
            ...(Number.isSafeInteger(Number(params.search)) ? [
              { movideskId: Number(params.search) },
              { taskNumber: Number(params.search) },
            ] : []),
          ] }] : []),
        ],
      }),
      select: {
        id: true, taskNumber: true, movideskId: true, subject: true,
        status: true, baseStatus: true, client: true, owner: true,
        category: true, cause: true, reason: true, justification: true,
        service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
        deliveredVersion: true, lastActionDate: true, lastUpdate: true,
        reopenedDate: true, resolvedInFirstCall: true, rawData: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
      prisma.ticket.findMany({
        where: scopedTicketWhere(),
        select: { taskNumber: true, movideskId: true },
      }),
    ]);
    const taskIds = baseTickets.map((item) => item.taskNumber).filter((value): value is number => value !== null);
    const movideskIds = baseTickets.map((item) => item.movideskId).filter((value): value is number => value !== null);
    const csatResponses = movideskIds.length ? await prisma.movideskSurveyResponse.findMany({
      where: { ticketId: { in: movideskIds }, type: 2 },
      orderBy: [{ ticketId: "asc" }, { responseDate: "desc" }],
      distinct: ["ticketId"],
      select: { ticketId: true, value: true, commentary: true, responseDate: true },
    }) : [];
    const csatByTicket = new Map<number, (typeof csatResponses)[number]>();
    for (const response of csatResponses) {
      if (response.ticketId && !csatByTicket.has(response.ticketId)) csatByTicket.set(response.ticketId, response);
    }

    if (params.issue === "__coordinationOverview") {
      const linked = taskIds.length ? await prisma.azureWorkItem.findMany({
        where: scopedAzureWhere({ id: { in: taskIds } }),
        select: { id: true, workItemType: true, state: true, deliveredVersion: true },
      }) : [];
      const byId = new Map(linked.map((item) => [item.id, item]));
      const normalize = normalizeOperationalText;
      // O overview histórico usava baseStatus estrito para "aberto"; preserve esse recorte aqui.
      const open = (ticket: (typeof baseTickets)[number]) =>
        OPEN_TICKET_BASE_STATES.includes((ticket.baseStatus ?? "") as typeof OPEN_TICKET_BASE_STATES[number])
        && isOperationalTicketOpen(ticket);
      const finalized = (ticket: (typeof baseTickets)[number]) =>
        ["Resolved", "Closed"].includes(ticket.baseStatus ?? "")
        || /conclu|fechad|encerrad|resolvid|cancelad/.test(normalize(ticket.status));
      const terminal = isTerminalWorkItemState;
      const support = (type: string) => normalize(type).includes("apoio");
      const staleThreshold = hoursBefore(now, OPERATIONAL_AGING.ticketStaleHours);
      const analytics = new Map(baseTickets.map((ticket) => [ticket.id, analyzeMovideskIndicators(ticket.rawData)]));
      const awaitingReturnOverdue = baseTickets.filter((ticket) => {
        const movement = ticket.lastActionDate ?? ticket.lastUpdate;
        return open(ticket) && (/aguardando.*retorno|retorno.*cliente/.test(normalize(ticket.status)) || /aguardando.*retorno|retorno.*cliente/.test(normalize(ticket.justification))) && Boolean(movement && movement < staleThreshold);
      }).length;
      const reopenedTickets = baseTickets.filter((ticket) => open(ticket) && (analytics.get(ticket.id)?.reopenCount ?? 0) > 0).length;
      const excessiveOwnerHandoffs = baseTickets.filter((ticket) => open(ticket) && (analytics.get(ticket.id)?.ownerHandoffs ?? 0) >= 3).length;
      const danglingTaskTickets = baseTickets.filter((ticket) => open(ticket) && ticket.taskNumber !== null && !byId.has(ticket.taskNumber)).length;
      const ticketOpenTaskFinished = baseTickets.filter((ticket) => {
        if (!open(ticket) || !ticket.taskNumber) return false;
        const task = byId.get(ticket.taskNumber);
        return Boolean(task && !support(task.workItemType) && terminal(task.state) && task.deliveredVersion?.trim());
      }).length;
      const ticketClosedTaskOpen = baseTickets.filter((ticket) => {
        if (!finalized(ticket) || !ticket.taskNumber) return false;
        const task = byId.get(ticket.taskNumber);
        return Boolean(task && !support(task.workItemType) && !terminal(task.state));
      }).length;
      const result = {
        summary: { awaitingReturnOverdue, reopenedTickets, excessiveOwnerHandoffs, ticketOpenTaskFinished, ticketClosedTaskOpen, danglingTaskTickets },
        samples: [],
        filters: { clients: [...SIMER_CLIENTS], users: [...SUPPORT_ANALYSTS], types: ["Correção Clientes", "Evolução", "APOIO"] },
      };
      return { kind: "overview" as const, result };
    }

    const scope: Prisma.AzureWorkItemWhereInput = {
      AND: [
        azureOperationalScope(),
        {
          OR: [
            { createdByName: { in: [...SUPPORT_ANALYSTS], mode: "insensitive" } },
            { assignedToName: { in: [...SUPPORT_ANALYSTS], mode: "insensitive" } },
            { client: { in: [...SIMER_CLIENTS], mode: "insensitive" } },
            ...SIMER_CLIENTS.map((client) => ({ participantClients: { contains: client, mode: "insensitive" as const } })),
            ...(taskIds.length ? [{ id: { in: taskIds } }] : []),
            ...(movideskIds.length ? [{ movideskTicket: { in: movideskIds } }] : []),
            { participantMovideskTickets: { not: null } },
          ],
        },
        ...(types.length ? [{ workItemType: { in: types, mode: "insensitive" as const } }] : []),
        ...(clients.length ? [{ OR: [
          { client: { in: clients, mode: "insensitive" as const } },
          ...clients.map((client) => ({ participantClients: { contains: client, mode: "insensitive" as const } })),
          ...(taskIds.length ? [{ id: { in: taskIds } }] : []),
        ] }] : []),
        ...(users.length ? [{ OR: [
          { createdByName: { in: users, mode: "insensitive" as const } },
          { assignedToName: { in: users, mode: "insensitive" as const } },
          ...(taskIds.length ? [{ id: { in: taskIds } }] : []),
        ] }] : []),
        ...(params.search ? [{ OR: [
          { title: { contains: params.search, mode: "insensitive" as const } },
          ...(Number.isSafeInteger(Number(params.search)) ? [{ id: Number(params.search) }] : []),
        ] }] : []),
      ],
    };

    /*
     * O vínculo pode ter sido preenchido em qualquer lado da integração:
     * AzureWorkItem.movideskTicket ou Ticket.taskNumber. Para qualidade dos
     * dados, ambos são vínculos válidos, inclusive para Correção, Evolução e APOIO.
     */
    const linkedTaskIds = [...new Set(allTicketLinks
      .map((item) => item.taskNumber)
      .filter((value): value is number => value !== null))];
    const linkedTaskIdSet = new Set(linkedTaskIds);

    /* Uma única leitura substitui cinco counts e duas listagens do mesmo escopo. */
    const linkedTaskCandidates = await prisma.azureWorkItem.findMany({
      where: scopedAzureWhere({ AND: [scope] }),
      orderBy: [{ azureClosedAt: "desc" }, { azureChangedAt: "desc" }],
      select: {
        id: true, workItemType: true, title: true, state: true,
        createdByName: true,
        client: true, participantClients: true, assignedToName: true,
        module: true, registeredVersion: true, deliveredVersion: true,
        movideskTicket: true, participantMovideskTickets: true,
      },
    });
    const taskIdScope = new Set(taskIds);
    const movideskIdScope = new Set(movideskIds);
    const normalizeScopeValue = (value: string | null) => (value ?? "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    const belongsToOperationalScope = (item: (typeof linkedTaskCandidates)[number]) => {
      const people = [item.createdByName, item.assignedToName].map(normalizeScopeValue);
      const clients = [item.client, item.participantClients].map(normalizeScopeValue);
      return SUPPORT_ANALYSTS.some((analyst) => people.includes(normalizeScopeValue(analyst)))
        || SIMER_CLIENTS.some((client) => clients.some((value) => value.includes(normalizeScopeValue(client))))
        || taskIdScope.has(item.id)
        || Boolean(item.movideskTicket && movideskIdScope.has(item.movideskTicket))
        || (item.participantMovideskTickets?.match(/\d+/g) ?? [])
          .some((id) => movideskIdScope.has(Number(id)));
    };
    const linkedTasks = linkedTaskCandidates.filter(belongsToOperationalScope);
    const typedTicketIds = new Set<number>();
    const typedTaskIds = new Set(linkedTasks.map((task) => task.id));
    for (const task of linkedTasks) {
      if (task.movideskTicket) typedTicketIds.add(task.movideskTicket);
      (task.participantMovideskTickets?.match(/\d+/g) ?? []).forEach((id) => typedTicketIds.add(Number(id)));
    }
    const scopedTickets = types.length
      ? baseTickets.filter((ticket) => typedTicketIds.has(ticket.movideskId) || (ticket.taskNumber !== null && typedTaskIds.has(ticket.taskNumber)))
      : baseTickets;

    const normalizeStatus = (value: string) => normalizeOperationalText(value);
    const isTicketOpen = (ticket: { baseStatus: string | null; status: string }) =>
      isOperationalTicketOpen(ticket, { excludeNormalizedStatuses: ["aguardando validar versao"] });
    const isAwaitingReturn = (ticket: { status: string; justification?: string | null }) => {
      const status = normalizeStatus(ticket.status);
      const justification = normalizeStatus(ticket.justification ?? "");
      return /aguardando.*retorno|retorno.*cliente/.test(status)
        || /aguardando.*retorno|retorno.*cliente/.test(justification);
    };
    const isMissingClassification = (value: string | null) => {
      const normalized = normalizeStatus(value ?? "");
      return !normalized || ["nao informado", "sem causa", "sem categoria", "sem motivo", "outros", "outro", "-"].includes(normalized);
    };
    const isTicketFinalized = (ticket: { baseStatus: string | null; status: string }) => {
      const status = normalizeStatus(ticket.status);
      return ["Resolved", "Closed"].includes(ticket.baseStatus ?? "")
        || /conclu|fechad|encerrad|resolvid|cancelad/.test(status);
    };
    const isSupportTask = (task: { workItemType: string }) => normalizeStatus(task.workItemType).includes("apoio");
    const isCanceledTask = (state: string) => /cancelad|canceled|remov|deleted|exclu/.test(normalizeStatus(state));
    const isTerminalTask = isTerminalWorkItemState;
    const finishedLinkedTasks = linkedTasks.filter((item) => isTerminalTask(item.state));
    const activeLinkedTasks = linkedTasks.filter((item) => !isTerminalTask(item.state));

    const existingTaskIds = new Set(linkedTasks.map((item) => item.id));
    const danglingTickets = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && ticket.taskNumber !== null && !existingTaskIds.has(ticket.taskNumber),
    );
    const movideskLinkCounts = new Map<number, number>();
    activeLinkedTasks.forEach((item) => {
      if (item.movideskTicket) {
        movideskLinkCounts.set(item.movideskTicket, (movideskLinkCounts.get(item.movideskTicket) ?? 0) + 1);
      }
    });
    const duplicatedTickets = scopedTickets.filter(ticket => (movideskLinkCounts.get(ticket.movideskId) ?? 0) > 1);
    const withoutTicket = activeLinkedTasks.filter((item) =>
      !item.movideskTicket && !item.participantMovideskTickets && !linkedTaskIdSet.has(item.id),
    );
    const withoutClient = activeLinkedTasks.filter((item) =>
      !isSupportTask(item) && !item.client && !item.participantClients,
    );
    const withoutModule = activeLinkedTasks.filter((item) => !item.module);
    const withoutOwner = activeLinkedTasks.filter((item) => !item.assignedToName);
    const activeTaskWithVersion = activeLinkedTasks.filter((item) =>
      !isSupportTask(item) && Boolean(item.deliveredVersion?.trim()),
    );
    const sameClient = (left: string, right: string) => {
      const normalizedLeft = normalizeStatus(left).replace(/[^a-z0-9]+/g, " ").trim();
      const normalizedRight = normalizeStatus(right).replace(/[^a-z0-9]+/g, " ").trim();
      return normalizedLeft === normalizedRight
        || normalizedLeft.includes(normalizedRight)
        || normalizedRight.includes(normalizedLeft);
    };
    const completedWithoutVersionTasks = finishedLinkedTasks.filter((item) =>
      !isSupportTask(item) && !isCanceledTask(item.state) && !item.deliveredVersion?.trim(),
    );
    const createLinkIndex = (items: typeof linkedTasks) => {
      const byId = new Map(items.map((item) => [item.id, item]));
      const byTicket = new Map<number, (typeof items)[number]>();
      items.forEach((item) => {
        if (item.movideskTicket) byTicket.set(item.movideskTicket, item);
        (item.participantMovideskTickets?.match(/\d+/g) ?? [])
          .forEach((id) => byTicket.set(Number(id), item));
      });
      return { byId, byTicket };
    };
    const allLinks = createLinkIndex(linkedTasks);
    const finishedLinks = createLinkIndex(finishedLinkedTasks);
    const activeLinks = createLinkIndex(activeLinkedTasks);
    const findLinkedTask = (
      ticket: (typeof scopedTickets)[number],
      index: ReturnType<typeof createLinkIndex>,
    ) => (ticket.taskNumber ? index.byId.get(ticket.taskNumber) : undefined)
      ?? index.byTicket.get(ticket.movideskId);

    const ticketsAwaitingClosure = scopedTickets.flatMap((ticket) => {
      if (!isTicketOpen(ticket)) return [];
      const task = findLinkedTask(ticket, finishedLinks);
      if (task && isSupportTask(task)) return [];
      if (!task) return [];
      // A pendência de encerramento depende da entrega oficial da Tarefa no Azure.
      // Tarefas canceladas e tickets em "Aguardando validar versão" não entram neste recorte.
      const hasDeliveredVersion = Boolean(task.deliveredVersion?.trim());
      return !isCanceledTask(task.state) && hasDeliveredVersion ? [{ ticket, task }] : [];
    });
    const ticketsFinishedWithoutDelivery = scopedTickets.flatMap((ticket) => {
      if (!isTicketOpen(ticket)) return [];
      const task = findLinkedTask(ticket, finishedLinks);
      return task && !isSupportTask(task) && !isCanceledTask(task.state) && !task.deliveredVersion?.trim()
        ? [{ ticket, task }]
        : [];
    });
    const closedTicketsWithActiveTask = scopedTickets.flatMap((ticket) => {
      if (!isTicketFinalized(ticket)) return [];
      const task = findLinkedTask(ticket, activeLinks);
      return task && !isSupportTask(task) ? [{ ticket, task }] : [];
    });
    const clientMismatches = scopedTickets.flatMap((ticket) => {
      const task = findLinkedTask(ticket, allLinks);
      if (!task || !ticket.client || isSupportTask(task)) return [];
      if (!isTicketOpen(ticket) && isTerminalTask(task.state)) return [];
      const taskClients = [
        ...(task.client ? [task.client] : []),
        ...(task.participantClients?.split(/[;,\r\n]+/).map((value) => value.trim()).filter(Boolean) ?? []),
      ];
      if (!taskClients.length) return [];
      return taskClients.some((taskClient) => sameClient(taskClient, ticket.client!))
        ? []
        : [{ ticket, task }];
    });
    const ticketByMovidesk = new Map(allTicketLinks.map((ticket) => [ticket.movideskId, ticket]));
    const supportDivergences = activeLinkedTasks.filter((task) => {
      if (!isSupportTask(task)) return false;
      const linkedIds = [
        ...(task.movideskTicket ? [task.movideskTicket] : []),
        ...(task.participantMovideskTickets?.match(/\d+/g) ?? []).map(Number),
      ];
      if (!linkedIds.length) return false;
      return linkedIds.some((id) => {
        const ticket = ticketByMovidesk.get(id);
        return !ticket || (ticket.taskNumber !== null && ticket.taskNumber !== task.id);
      });
    });

    const analyticsByTicketId = new Map(scopedTickets.map((ticket) => [
      ticket.id,
      analyzeMovideskIndicators(ticket.rawData),
    ]));
    const staleThreshold = hoursBefore(now, OPERATIONAL_AGING.ticketStaleHours);
    const lastMovement = (ticket: (typeof scopedTickets)[number]) => ticketLastRecordedMovement(ticket);
    const awaitingReturnWithoutCause = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && isAwaitingReturn(ticket) && isMissingClassification(ticket.cause),
    );
    const awaitingReturnOverdue = scopedTickets.filter((ticket) => {
      const movement = lastMovement(ticket);
      return isTicketOpen(ticket) && isAwaitingReturn(ticket)
        && Boolean(movement && movement < staleThreshold);
    });
    const reopenedTickets = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && (analyticsByTicketId.get(ticket.id)?.reopenCount ?? 0) > 0,
    );
    const excessiveOwnerHandoffs = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && (analyticsByTicketId.get(ticket.id)?.ownerHandoffs ?? 0) >= 3,
    );
    const lowSatisfaction = scopedTickets.filter((ticket) => {
      const score = csatByTicket.get(ticket.movideskId)?.value;
      return isTicketOpen(ticket) && score !== null && score !== undefined && score >= 1 && score <= 2;
    });
    const problemWithoutCause = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket)
      && normalizeStatus(ticket.category ?? "") === "problema"
      && isMissingClassification(ticket.cause),
    );
    const doubtWithoutReason = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket)
      && normalizeStatus(ticket.category ?? "") === "duvida"
      && isMissingClassification(ticket.reason),
    );
    const withoutCategory = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && isMissingClassification(ticket.category),
    );
    const classificationReviewByTicketId = new Map(
      scopedTickets.map((ticket) => [ticket.id, isTicketOpen(ticket) ? reviewTicketClassification(ticket) : null] as const),
    );
    const suspectedClassification = scopedTickets.filter((ticket) =>
      classificationReviewByTicketId.get(ticket.id) !== null,
    );

    /*
     * Auditoria inicial do campo Serviço do Movidesk.
     *
     * Nesta primeira etapa não tentamos "adivinhar" automaticamente um
     * serviço específico. Identificamos classificações ausentes ou
     * excessivamente genéricas e expomos a hierarquia já sincronizada.
     * Isso cria uma base segura para, na próxima evolução, cruzar assunto,
     * categoria e catálogo oficial de serviços para sugerir o serviço correto.
     */
    const ticketServicePath = (ticket: (typeof scopedTickets)[number]) =>
      [ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel]
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value));

    const hasNoService = (ticket: (typeof scopedTickets)[number]) =>
      !ticket.service?.trim() && ticketServicePath(ticket).length === 0;

    const isGenericSimerService = (ticket: (typeof scopedTickets)[number]) => {
      const path = ticketServicePath(ticket).map(normalizeStatus);
      const service = normalizeStatus(ticket.service ?? "");
      const values = [...path, service].filter(Boolean);
      if (!values.some((value) => /simer/.test(value))) return false;

      const specificValues = values.filter((value) =>
        !/^(atendimento ao cliente|siagri simer|simer|siagri)$/.test(value),
      );
      return specificValues.length === 0;
    };

    const withoutService = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && hasNoService(ticket),
    );
    const genericSimerService = scopedTickets.filter((ticket) =>
      isTicketOpen(ticket) && !hasNoService(ticket) && isGenericSimerService(ticket),
    );

    /*
     * Catálogo vivo: usa todos os caminhos de Serviço já sincronizados do
     * Movidesk no escopo SIMER. Assim a cobertura cresce automaticamente
     * conforme a operação utiliza novos serviços, sem depender de deploy.
     */
    const dynamicServiceCatalog = new Map<string, SimerServiceCatalogItem>();
    for (const seed of SIMER_SERVICE_CATALOG) dynamicServiceCatalog.set(normalizeStatus(seed.path), seed);
    for (const ticket of scopedTickets) {
      const path = ticketServicePath(ticket).join(" » ") || ticket.service?.trim() || "";
      if (!path || !/simer/i.test(path)) continue;
      const segments = path.split("»").map((value) => value.trim()).filter(Boolean);
      const name = segments.at(-1) ?? path;
      const module = segments.find((value, index) =>
        index >= 2 && !/^(siagri simer|simer)$/i.test(value),
      ) ?? null;
      dynamicServiceCatalog.set(normalizeStatus(path), {
        id: `observed:${normalizeStatus(path)}`,
        path,
        name,
        module,
      });
    }
    const serviceCatalog = [...dynamicServiceCatalog.values()];

    const serviceSuggestionByTicketId = new Map(
      scopedTickets.filter(isTicketOpen).map((ticket) => [
            ticket.id,
            suggestSimerService({
              subject: ticket.subject,
              category: ticket.category,
              cause: ticket.cause,
              currentService: ticket.service,
              serviceFirstLevel: ticket.serviceFirstLevel,
              serviceSecondLevel: ticket.serviceSecondLevel,
              serviceThirdLevel: ticket.serviceThirdLevel,
            }, serviceCatalog),
          ] as const),
    );

    const suspectedServiceMismatch = scopedTickets.filter((ticket) => {
          if (!isTicketOpen(ticket)) return false;
          const suggestion = serviceSuggestionByTicketId.get(ticket.id);
          if (!suggestion || suggestion.confidence === "LOW") return false;
          const current = normalizeStatus(ticketServicePath(ticket).join(" » ") || ticket.service || "");
          const suggested = normalizeStatus(suggestion.path);
          return Boolean(current && current !== suggested && !suggested.includes(current));
        });

    const toTicketSample = ({ ticket, task }: { ticket: (typeof scopedTickets)[number]; task: (typeof linkedTasks)[number] }) => ({
          id: ticket.id,
          workItemType: task.workItemType,
          title: ticket.subject,
          state: ticket.status,
          client: ticket.client,
          module: null,
          assignedToName: ticket.owner,
          taskAssignedToName: task.assignedToName,
          createdByName: task.createdByName,
          movideskTicket: ticket.movideskId,
          registeredVersion: task.registeredVersion,
          deliveredVersion: task.deliveredVersion,
          taskNumber: task.id,
          taskState: task.state,
          taskTitle: task.title,
          taskClient: task.client,
          source: "MOVIDESK" as const,
        });
    const toClassificationSample = (ticket: (typeof scopedTickets)[number]) => ({
      id: ticket.id,
      workItemType: "Atendimento Movidesk",
      title: ticket.subject,
      state: ticket.status,
      client: ticket.client,
      module: null,
      assignedToName: ticket.owner,
      category: ticket.category,
      cause: ticket.cause,
      reason: ticket.reason,
      service: ticket.service,
      serviceFirstLevel: ticket.serviceFirstLevel,
      serviceSecondLevel: ticket.serviceSecondLevel,
      serviceThirdLevel: ticket.serviceThirdLevel,
      servicePath: ticketServicePath(ticket).join(" » ") || ticket.service || null,
      serviceSuggestion: serviceSuggestionByTicketId.get(ticket.id) ?? null,
      classificationReview: classificationReviewByTicketId.get(ticket.id) ?? null,
      movideskTicket: ticket.movideskId,
      registeredVersion: null,
      deliveredVersion: ticket.deliveredVersion,
      taskNumber: ticket.taskNumber,
      lastMovement: lastMovement(ticket),
      resolvedInFirstCall: ticket.resolvedInFirstCall,
      ...analyticsByTicketId.get(ticket.id),
      satisfactionScore: csatByTicket.get(ticket.movideskId)?.value ?? null,
      satisfactionComment: csatByTicket.get(ticket.movideskId)?.commentary ?? null,
      source: "MOVIDESK" as const,
    });
    const toAzureSample = (task: (typeof linkedTasks)[number]) => ({ ...task, taskNumber: task.id, source: "AZURE" as const });
    const occurrences = {
      problemWithoutCause: problemWithoutCause.map(toClassificationSample),
      doubtWithoutReason: doubtWithoutReason.map(toClassificationSample),
      withoutCategory: withoutCategory.map(toClassificationSample),
      awaitingReturnWithoutCause: awaitingReturnWithoutCause.map(toClassificationSample),
      awaitingReturnOverdue: awaitingReturnOverdue.map(toClassificationSample),
      reopenedTickets: reopenedTickets.map(toClassificationSample),
      excessiveOwnerHandoffs: excessiveOwnerHandoffs.map(toClassificationSample),
      lowSatisfaction: lowSatisfaction.map(toClassificationSample),
      suspectedClassification: suspectedClassification.map(toClassificationSample),
      withoutService: withoutService.map(toClassificationSample),
      genericSimerService: genericSimerService.map(toClassificationSample),
      suspectedServiceMismatch: suspectedServiceMismatch.map(toClassificationSample),
      danglingTaskTickets: danglingTickets.map(toClassificationSample),
      duplicatedMovideskLinks: duplicatedTickets.map(toClassificationSample),
      ticketOpenTaskFinished: ticketsAwaitingClosure.map(toTicketSample),
      ticketOpenTaskWithoutDelivery: ticketsFinishedWithoutDelivery.map(toTicketSample),
      ticketClosedTaskOpen: closedTicketsWithActiveTask.map(toTicketSample),
      clientMismatch: clientMismatches.map(toTicketSample),
      supportLinkDivergence: supportDivergences.map(toAzureSample),
      withoutTicket: withoutTicket.map(toAzureSample),
      withoutClient: withoutClient.map(toAzureSample),
      withoutModule: withoutModule.map(toAzureSample),
      withoutOwner: withoutOwner.map(toAzureSample),
      activeTaskWithVersion: activeTaskWithVersion.map(toAzureSample),
      completedWithoutVersion: completedWithoutVersionTasks.map(toAzureSample),
    };

    const result = {
      summary: {
        ...Object.fromEntries(Object.entries(occurrences).map(([issue, records]) => [issue, records.length])),
        resolvedInFirstCall: scopedTickets.filter(ticket => ticket.resolvedInFirstCall === true).length,
        notResolvedInFirstCall: scopedTickets.filter(ticket => ticket.resolvedInFirstCall === false).length,
        serviceCatalogSize: serviceCatalog.length,
      },
      filters: {
        clients: [...SIMER_CLIENTS],
        users: [...SUPPORT_ANALYSTS],
        types: ["Correção Clientes", "Evolução", "APOIO"],
      },
    };
    return { kind: "quality" as const, result, occurrences, types, clients, users };
  }
}

const coordinationMetricKeysForTrend = [
  "ticketOpenTaskFinished", "ticketOpenTaskWithoutDelivery", "ticketClosedTaskOpen",
  "danglingTaskTickets", "reopenedTickets", "excessiveOwnerHandoffs", "withoutTicket",
  "withoutClient", "problemWithoutCause", "doubtWithoutReason", "withoutCategory", "suspectedClassification", "genericSimerService",
];


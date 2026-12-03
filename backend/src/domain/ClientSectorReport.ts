import { coordinationDateBoundary, coordinationDayKey, coordinationMonthKey } from "./CoordinationPeriod";
import { qualityTaskActive, qualityTaskCompleted, qualityTicketOpen } from "./OperationalQualityEvidence";
import { resolveSimerClient } from "./OperationalScope";
import { mapPriority, normalizeDomainText } from "./TicketClassificationRules";

export const releaseReviewDays = 14;
const dayMs = 86_400_000;
const unknownRoutine = "Rotina não informada";
const noArea = /^(?:simer|siagri|siagri simer|atendimento(?: ao cliente)?|suporte(?: simer)?|bds|outros?|nao informado|nao informada|nao classificado|nao classificada|sem setor|sem servico|geral|-)$/;
const clean = (value?: string | null) => normalizeDomainText(value).replace(/\s+/g, " ");

export type SectorTicketInput = {
  movideskId: number; subject: string; client: string | null; createdDate: Date; status: string; baseStatus: string | null;
  category: string | null; cause: string | null; causeDetail?: string | null; urgency: string | null; owner: string | null; taskNumber: number | null;
  businessArea: string | null; department: string | null; service: string | null;
  serviceFirstLevel: string | null; serviceSecondLevel: string | null; serviceThirdLevel: string | null;
  actions: readonly { description: string | null }[];
};

export type SectorTaskInput = {
  id: number; title: string; workItemType: string; state: string; client: string | null; participantClients: string | null;
  module: string | null; process: string | null; movideskTicket: number | null; participantMovideskTickets: string | null;
  azureClosedAt: Date | null; deliveredVersion: string | null; criticality: string | null; blockedProcess: boolean | null;
};

type Scope = { client: string; sector: string; from: string; to: string };
type Area = { key: string; label: string };
export type TicketKind = "support" | "improvement" | "adaptation" | "other";
export const sectorKindLabels: Record<TicketKind, string> = {
  support: "Suporte", improvement: "Melhoria", adaptation: "Adequação", other: "Outras / sem classificação",
};
export const sectorEvidenceLabels = {
  reported: "Relato registrado", temporal: "Indício temporal",
} as const;
export const sectorScopeLabels = {
  ticket: "Atendimento do setor", module: "Cliente e módulo no Azure",
} as const;

const supportCategories = new Set(["problema", "duvida", "bug", "incidente", "solicitacao de servico", "orientacao", "solucao de contorno"]);
const list = (value: string | null) => (value ?? "").split(/[;,\r\n]+/).map(item => item.trim()).filter(Boolean);
const path = (value: string | null) => (value ?? "").split(/»|\s+[>/]\s+/).map(item => item.trim()).filter(Boolean);

function areaOf(value: string | null): Area | null {
  const label = value?.trim().replace(/^(?:área|area|setor|departamento)\s+(?:de\s+)?/i, "").trim();
  const key = clean(label);
  if (!label || !key || noArea.test(key)) return null;
  if (["financeiro", "financeira", "financas", "gestao financeira"].includes(key)) return { key: "financeiro", label: "Financeiro" };
  return { key, label };
}

function servicePath(ticket: SectorTicketInput) {
  const reported = path(ticket.service);
  const hierarchy = [ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel]
    .flatMap(path);
  const specific = (values: string[]) => values.filter(value => areaOf(value)).length;
  return specific(reported) > specific(hierarchy) || (specific(reported) === specific(hierarchy) && reported.length > hierarchy.length)
    ? reported : hierarchy;
}

export function identifyTicketSector(ticket: SectorTicketInput) {
  const hierarchy = servicePath(ticket);
  const product = hierarchy.findIndex(value => /^(?:siagri )?simer$/.test(clean(value)));
  // Um único serviço pode ser a rotina. O módulo só é inferido dentro da hierarquia SIMER.
  const serviceArea = product >= 0 ? hierarchy.slice(product + 1).map(areaOf).find(Boolean) : null;
  const financeModule = hierarchy.length === 1 && areaOf(hierarchy[0]!)?.key === "financeiro" ? areaOf(hierarchy[0]!) : null;
  const area = areaOf(ticket.businessArea) ?? areaOf(ticket.department) ?? serviceArea ?? financeModule ?? null;
  const routine = [...hierarchy].reverse().find(value => {
    const context = areaOf(value);
    return context && context.key !== area?.key;
  }) ?? unknownRoutine;
  return { area, routine, service: hierarchy.join(" » ") || null };
}

function isClientOfTask(task: SectorTaskInput, client: string) {
  return [task.client, ...list(task.participantClients)].some(name => resolveSimerClient(name) === client);
}

function taskTicketIds(task: SectorTaskInput) {
  return [task.movideskTicket, ...list(task.participantMovideskTickets).filter(value => /^\d+$/.test(value)).map(Number)]
    .filter((id): id is number => Boolean(id));
}

function declaredTaskKind(type: string) {
  if (clean(type) === "correcao clientes") return "Correção" as const;
  if (clean(type) === "evolucao") return "Evolução" as const;
  return null;
}

export function sectorOptions(client: string, tickets: SectorTicketInput[], tasks: SectorTaskInput[]) {
  const options = new Map<string, Area>();
  for (const ticket of tickets) {
    if (resolveSimerClient(ticket.client) !== client) continue;
    const { area } = identifyTicketSector(ticket);
    if (area) options.set(area.key, area);
  }
  for (const task of tasks) {
    if (!declaredTaskKind(task.workItemType) || !isClientOfTask(task, client)) continue;
    const area = areaOf(task.module);
    if (area && !options.has(area.key)) options.set(area.key, area);
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

function ticketKind(category: string | null): TicketKind {
  const label = clean(category);
  if (label === "adequacao") return "adaptation";
  if (["melhoria", "evolucao", "solicitacao de melhoria"].includes(label)) return "improvement";
  return supportCategories.has(label) ? "support" : "other";
}

function versionsOf(value: string | null) {
  const matches = clean(value).match(/\b\d+(?:\.\d+){1,3}(?:-[a-z][a-z0-9]*(?:\.\d+)*)?\b/g) ?? [];
  return [...new Set(matches)];
}

function symptom(value: string) {
  return clean(value)
    .replace(/\b(?:ticket|atendimento|chamado)\s*#?\d+\b/g, " ")
    .replace(/\b\d+(?:[.\/-]\d+)*\b/g, " ")
    .replace(/[^a-z]+/g, " ").trim().replace(/\s+/g, " ");
}

function recurringSymptom(subject: string) {
  const key = symptom(subject);
  const content = key.split(" ").filter(word => word.length >= 3 && !["erro", "duvida", "sistema", "financeiro", "problema", "simer", "ajuda"].includes(word));
  return key.length >= 12 && content.length >= 2 ? key : null;
}

function plainText(value: string | null) {
  return clean(value?.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " "));
}

const blockedInMovidesk = /\b(?:rotina (?:esta |ficou )?(?:bloqueada|parada|indisponivel)|setor (?:esta |ficou )?parado|operacao (?:esta |ficou )?(?:parada|bloqueada)|impede (?:o |a )?processo|nao consegue (?:pagar|receber|fechar o caixa))\b/;
const afterRelease = /\b(?:apos|depois d[aeo]|desde)\s+(?:(?:a |o |uma |da |do )?)(?:(?:nova |ultima )?versao|atualizacao|implantacao|liberacao|entrega|melhoria|evolucao)|\bregressao (?:com|apos|na|da)\b/;
const failure = /\b(?:erro|falha|defeito|bug|divergencia|indisponivel|nao (?:gera|salva|funciona|abre|calcula|permite))\b/;
const evidenceText = (ticket: SectorTicketInput) => [ticket.subject, ticket.cause, ticket.causeDetail ?? null, ...ticket.actions.map(action => action.description)].map(plainText);

type TicketRow = ReturnType<typeof prepareTicket>;
type TaskRow = {
  id: number; title: string; kind: "Correção" | "Evolução"; state: string; process: string | null;
  closedAt: string | null; versions: string[]; ticketIds: number[]; scopeEvidence: keyof typeof sectorScopeLabels;
  blocked: boolean; active: boolean; missingDate: boolean;
};
type ReleaseCase = {
  ticketId: number; routine: string; openedAt: string; evidence: keyof typeof sectorEvidenceLabels;
  versions: string[]; taskIds: number[]; reason: string;
};
export type SectorGapKey = "critical" | "recurring" | "release" | "delivery" | "link" | "area";
type Gap = { key: SectorGapKey; title: string; count: number; ticketIds: number[]; taskIds: number[]; action: string };

function prepareTicket(ticket: SectorTicketInput, tasks: SectorTaskInput[]) {
  const { area, routine, service } = identifyTicketSector(ticket);
  const validTasks = tasks.filter(task => qualityTaskActive(task.state) || qualityTaskCompleted(task.state));
  const priorities = [ticket.urgency, ...validTasks.map(task => task.criticality)];
  const priority = priorities.some(value => /\b(?:critic[oa]|p1)\b/.test(clean(value))) ? "P1" as const : mapPriority(...priorities);
  const blockedBy = tasks.filter(task => task.blockedProcess === true && qualityTaskActive(task.state)).map(task => task.id);
  const movement = evidenceText(ticket);
  const blockedText = movement.some(value => !/\b(?:nao (?:esta|ficou|houve)|sem impacto|desbloquead[oa])\b/.test(value) && blockedInMovidesk.test(value));
  const impact = blockedBy.length ? "Processo bloqueado no Azure" : blockedText ? "Bloqueio relatado no Movidesk" : null;
  return {
    id: ticket.movideskId, subject: ticket.subject, openedAt: ticket.createdDate.toISOString(),
    month: coordinationMonthKey(ticket.createdDate), category: ticket.category, kind: ticketKind(ticket.category),
    status: ticket.status, open: qualityTicketOpen(ticket), area: area?.label ?? null, routine, service,
    owner: ticket.owner, cause: ticket.cause, priority, impact,
    declaredTaskId: ticket.taskNumber, taskIds: tasks.map(task => task.id),
  };
}

function releaseReview(input: SectorTicketInput, row: TicketRow, delivered: TaskRow[]): ReleaseCase | null {
  const snippets = evidenceText(input);
  const recordedProblem = ["bug", "problema", "incidente"].includes(clean(input.category));
  const hasSymptom = failure.test(clean(input.subject));
  const report = snippets.find(value => afterRelease.test(value) && (recordedProblem || hasSymptom || failure.test(value)));
  if (!report && !hasSymptom) return null;
  const versions = versionsOf(report ?? null);
  const opened = input.createdDate.getTime();
  const beforeOpening = delivered.filter(task => {
    const difference = opened - Date.parse(task.closedAt!);
    return difference > 0 && difference <= releaseReviewDays * dayMs;
  });
  const sameRoutine = (task: TaskRow) => row.routine !== unknownRoutine && clean(task.process) === clean(row.routine);
  const compatible = (task: TaskRow) => sameRoutine(task) || row.taskIds.includes(task.id)
    || row.routine === unknownRoutine || !task.process;
  const candidate = versions.length
    ? beforeOpening.filter(task => compatible(task) && task.versions.some(version => versions.includes(version)))
    : beforeOpening.filter(task => sameRoutine(task) && (!report || !/\b(?:melhoria|evolucao)\b/.test(report) || task.kind === "Evolução"));
  if (report) return {
    ticketId: row.id, routine: row.routine, openedAt: row.openedAt, evidence: "reported", versions, taskIds: candidate.map(task => task.id),
    reason: candidate.length ? "O Movidesk registra um relato após a mudança e há entrega anterior compatível para investigação."
      : "O Movidesk registra um relato após a mudança. A entrega correspondente precisa ser confirmada.",
  };
  if (candidate.length !== 1) return null;
  return {
    ticketId: row.id, routine: row.routine, openedAt: row.openedAt, evidence: "temporal",
    versions: candidate[0]!.versions, taskIds: [candidate[0]!.id],
    reason: `Sintoma registrado na mesma rotina em até ${releaseReviewDays} dias após a entrega. A origem exige validação.`,
  };
}

function publicSymptom(subject: string) {
  const value = clean(subject);
  if (/\b(?:lentidao|travamento|indisponivel|tempo limite)\b/.test(value)) return "Disponibilidade ou desempenho";
  if (/\b(?:divergencia|saldo incorreto|valor incorreto|calculo incorreto)\b/.test(value)) return "Divergência de valores";
  if (/\b(?:falha|erro|nao funciona)\b/.test(value)) return "Falha na rotina";
  if (/\b(?:duvida|orientacao|como realizar|como emitir|como fazer)\b/.test(value)) return "Dúvida de procedimento";
  return "Situação recorrente";
}

function groupSubjects(rows: TicketRow[]) {
  const groups = new Map<string, { title: string; publicTheme: string; routine: string; ticketIds: number[]; open: number; critical: number }>();
  for (const row of rows) {
    const symptom = recurringSymptom(row.subject);
    if (!symptom || row.routine === unknownRoutine) continue;
    const key = `${clean(row.routine)}|${symptom}`;
    const current = groups.get(key) ?? { title: row.subject, publicTheme: publicSymptom(row.subject), routine: row.routine, ticketIds: [], open: 0, critical: 0 };
    current.ticketIds.push(row.id);
    current.open += Number(row.open);
    current.critical += Number(row.priority === "P1" || Boolean(row.impact));
    groups.set(key, current);
  }
  return [...groups.values()].filter(group => group.ticketIds.length > 1)
    .sort((a, b) => b.ticketIds.length - a.ticketIds.length || b.open - a.open || a.title.localeCompare(b.title, "pt-BR"));
}

function monthlyRange(from: string, to: string) {
  const cursor = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  const months: string[] = [];
  while (cursor.toISOString().slice(0, 7) <= to.slice(0, 7)) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

export function buildClientSectorReport(scope: Scope, allTickets: SectorTicketInput[], allTasks: SectorTaskInput[], now = new Date()) {
  const start = coordinationDateBoundary(scope.from)!;
  const end = coordinationDateBoundary(scope.to, true)!;
  const endTime = Math.min(now.getTime(), end.getTime());
  const inPeriod = (date: Date) => date >= start && date.getTime() <= endTime;
  const clientTickets = allTickets.filter(ticket => resolveSimerClient(ticket.client) === scope.client);
  const ticketsById = new Map(clientTickets.map(ticket => [ticket.movideskId, ticket]));
  const sectorTickets = new Set(clientTickets.filter(ticket => identifyTicketSector(ticket).area?.key === scope.sector).map(ticket => ticket.movideskId));
  const explicitLinks = new Map<number, number[]>();
  for (const ticket of clientTickets) {
    if (ticket.taskNumber) explicitLinks.set(ticket.taskNumber, [...(explicitLinks.get(ticket.taskNumber) ?? []), ticket.movideskId]);
  }
  const taskLinks = new Map<number, SectorTaskInput[]>();
  const tasks: TaskRow[] = [];
  for (const task of allTasks) {
    const kind = declaredTaskKind(task.workItemType);
    if (!kind) continue;
    const reverse = taskTicketIds(task).filter(id => ticketsById.has(id));
    const direct = isClientOfTask(task, scope.client);
    // Uma referência unilateral para tarefa de outra conta exige confirmação no lado Azure.
    const linked = [...new Set([...reverse, ...(direct ? explicitLinks.get(task.id) ?? [] : [])])];
    const ticketIds = linked.filter(id => sectorTickets.has(id));
    const exactModule = areaOf(task.module)?.key === scope.sector;
    if (!ticketIds.length && (!direct || !exactModule || linked.length)) continue;
    for (const id of ticketIds) taskLinks.set(id, [...(taskLinks.get(id) ?? []), task]);
    const complete = qualityTaskCompleted(task.state);
    const closedAt = complete && task.azureClosedAt && task.azureClosedAt.getTime() <= now.getTime() ? task.azureClosedAt.toISOString() : null;
    const linkedRoutines = [...new Set(ticketIds.map(id => identifyTicketSector(ticketsById.get(id)!).routine).filter(routine => routine !== unknownRoutine))];
    tasks.push({
      id: task.id, title: task.title, kind, state: task.state, process: path(task.process).at(-1) ?? (linkedRoutines.length === 1 ? linkedRoutines[0]! : null),
      ticketIds, closedAt, versions: versionsOf(task.deliveredVersion), scopeEvidence: ticketIds.length ? "ticket" : "module",
      blocked: task.blockedProcess === true, active: qualityTaskActive(task.state), missingDate: complete && !closedAt,
    });
  }
  const rows = clientTickets.filter(ticket => sectorTickets.has(ticket.movideskId) && ticket.createdDate.getTime() <= endTime)
    .map(ticket => prepareTicket(ticket, taskLinks.get(ticket.movideskId) ?? []));
  const tickets = rows.filter(row => new Date(row.openedAt) >= start);
  const beforePeriod = rows.filter(row => new Date(row.openedAt) < start && row.open);
  const ticketSet = new Set(tickets.map(row => row.id));
  const operationalTasks = tasks.filter(task => task.ticketIds.some(id => ticketSet.has(id)));
  const periodTasks = tasks.filter(task => task.closedAt && inPeriod(new Date(task.closedAt)));
  const deliveries = periodTasks.filter(task => task.versions.length)
    .sort((a, b) => b.closedAt!.localeCompare(a.closedAt!) || a.id - b.id);
  const withoutVersion = periodTasks.filter(task => !task.versions.length);
  const missingDate = operationalTasks.filter(task => task.missingDate);
  const similar = groupSubjects(tickets);
  const pending = [...tickets.filter(ticket => ticket.open), ...beforePeriod];
  const critical = [...tickets, ...beforePeriod].filter(ticket => ticket.priority === "P1" || ticket.impact)
    .sort((a, b) => Number(b.open) - Number(a.open) || Number(Boolean(b.impact)) - Number(Boolean(a.impact)) || a.openedAt.localeCompare(b.openedAt));
  const relevantDeliveries = tasks.filter(task => task.closedAt && task.versions.length &&
    Date.parse(task.closedAt) >= start.getTime() - releaseReviewDays * dayMs && Date.parse(task.closedAt) <= endTime);
  const releaseCases = tickets.flatMap(ticket => {
    const match = releaseReview(ticketsById.get(ticket.id)!, ticket, relevantDeliveries);
    return match ? [match] : [];
  }).sort((a, b) => a.evidence.localeCompare(b.evidence) || b.openedAt.localeCompare(a.openedAt));
  const categoryLabels = new Map<string, { label: string; ticketIds: number[] }>();
  const themes = new Map<string, { routine: string; ticketIds: number[]; open: number }>();
  const openings = new Map<string, { total: number } & Record<TicketKind, number>>();
  const monthDeliveries = new Map<string, { corrections: number; evolutions: number }>();
  for (const ticket of tickets) {
    const key = clean(ticket.routine);
    const theme = themes.get(key) ?? { routine: ticket.routine, ticketIds: [], open: 0 };
    theme.ticketIds.push(ticket.id);
    theme.open += Number(ticket.open);
    themes.set(key, theme);
    const category = clean(ticket.category);
    const group = categoryLabels.get(category) ?? { label: ticket.category ?? "Sem categoria", ticketIds: [] };
    group.ticketIds.push(ticket.id);
    categoryLabels.set(category, group);
    const month = openings.get(ticket.month) ?? { total: 0, support: 0, improvement: 0, adaptation: 0, other: 0 };
    month.total++;
    month[ticket.kind]++;
    openings.set(ticket.month, month);
  }
  const releases = new Map<string, TaskRow[]>();
  for (const task of deliveries) {
    const month = coordinationMonthKey(new Date(task.closedAt!));
    const row = monthDeliveries.get(month) ?? { corrections: 0, evolutions: 0 };
    row[task.kind === "Correção" ? "corrections" : "evolutions"]++;
    monthDeliveries.set(month, row);
    for (const version of task.versions) releases.set(version, [...(releases.get(version) ?? []), task]);
  }
  const observedThrough = coordinationDayKey(new Date(endTime));
  const monthly = monthlyRange(scope.from, observedThrough).map(month => ({
    month, ...(openings.get(month) ?? { total: 0, support: 0, improvement: 0, adaptation: 0, other: 0 }),
    ...(monthDeliveries.get(month) ?? { corrections: 0, evolutions: 0 }),
  }));
  const unclassifiedArea = clientTickets.filter(ticket => inPeriod(ticket.createdDate) && !identifyTicketSector(ticket).area).length;
  const otherTaskIds = new Set(allTasks.filter(task => !declaredTaskKind(task.workItemType)).map(task => task.id));
  const unverifiedLinks = tickets.filter(ticket => ticket.declaredTaskId
    && !ticket.taskIds.includes(ticket.declaredTaskId) && !otherTaskIds.has(ticket.declaredTaskId));
  const gaps: Gap[] = [];
  const criticalOpen = critical.filter(ticket => ticket.open);
  if (criticalOpen.length) gaps.push({
    key: "critical", title: "Casos críticos em aberto", count: criticalOpen.length, ticketIds: criticalOpen.map(row => row.id), taskIds: [],
    action: "Confirmar impacto com o responsável do setor e combinar contorno, prioridade e prazo.",
  });
  if (similar.length) gaps.push({
    key: "recurring", title: "Sintomas repetidos na mesma rotina", count: similar.length, ticketIds: similar.flatMap(group => group.ticketIds), taskIds: [],
    action: "Validar causa-raiz com usuários-chave e combinar uma ação preventiva e uma meta de redução.",
  });
  if (releaseCases.length) gaps.push({
    key: "release", title: "Casos para investigar após entrega", count: releaseCases.length, ticketIds: releaseCases.map(row => row.ticketId),
    taskIds: [...new Set(releaseCases.flatMap(row => row.taskIds))],
    action: "Conferir versão instalada, data da atualização e passos de reprodução com o setor.",
  });
  if (withoutVersion.length || missingDate.length) gaps.push({
    key: "delivery", title: "Entrega com versão ou data a confirmar", count: withoutVersion.length + missingDate.length, ticketIds: [],
    taskIds: [...withoutVersion, ...missingDate].map(task => task.id),
    action: "Conferir a conclusão oficial e preencher a versão de entrega no Azure quando disponível.",
  });
  if (unverifiedLinks.length) gaps.push({
    key: "link", title: "Vínculos de desenvolvimento a validar", count: unverifiedLinks.length, ticketIds: unverifiedLinks.map(row => row.id), taskIds: [],
    action: "Conferir a referência que consta no atendimento e a participação do cliente na Tarefa.",
  });
  if (unclassifiedArea) gaps.push({
    key: "area", title: "Atendimentos do cliente sem setor identificado", count: unclassifiedArea, ticketIds: [], taskIds: [],
    action: "Revisar a classificação no Movidesk para ampliar a cobertura dos próximos relatórios.",
  });

  const visibleTicketIds = new Set([...ticketSet, ...pending.map(ticket => ticket.id)]);
  const visibleTasks = new Set([...periodTasks, ...missingDate].map(task => task.id));
  for (const item of releaseCases) item.taskIds.forEach(id => visibleTasks.add(id));

  return {
    scope, generatedAt: now.toISOString(), observedThrough, releaseReviewDays,
    summary: {
      opened: tickets.length, support: tickets.filter(ticket => ticket.kind === "support").length,
      improvement: tickets.filter(ticket => ticket.kind === "improvement").length,
      adaptation: tickets.filter(ticket => ticket.kind === "adaptation").length,
      open: pending.length, earlierOpen: beforePeriod.length, criticalOpen: criticalOpen.length,
      corrections: deliveries.filter(task => task.kind === "Correção").length,
      evolutions: deliveries.filter(task => task.kind === "Evolução").length,
      recurrenceGroups: similar.length, releaseCases: releaseCases.length, unclassifiedArea,
    },
    tickets, pending, critical, deliveries, monthly, releaseCases, gaps,
    coverage: { withoutVersion: withoutVersion.length, withoutConclusionDate: missingDate.length, unverifiedLinks: unverifiedLinks.length },
    tasks: tasks.filter(task => visibleTasks.has(task.id) || task.ticketIds.some(id => visibleTicketIds.has(id))),
    recurrences: similar, categories: [...categoryLabels.values()].sort((a, b) => b.ticketIds.length - a.ticketIds.length),
    themes: [...themes.values()].sort((a, b) => b.ticketIds.length - a.ticketIds.length || a.routine.localeCompare(b.routine, "pt-BR")),
    versions: [...releases].map(([version, items]) => ({
      version, taskIds: items.map(task => task.id), corrections: items.filter(task => task.kind === "Correção").length,
      evolutions: items.filter(task => task.kind === "Evolução").length, latest: items[0]!.closedAt!,
    })).sort((a, b) => b.latest.localeCompare(a.latest) || a.version.localeCompare(b.version, "pt-BR", { numeric: true })),
  };
}

export type ClientSectorReport = ReturnType<typeof buildClientSectorReport>;

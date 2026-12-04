import { deliveryVersions as versionsOf } from "./AzureDeliveryVersion";
import { coordinationDateBoundary, coordinationDayKey, coordinationMonthKey } from "./CoordinationPeriod";
import { qualityTaskActive, qualityTaskCompleted, qualityTicketOpen } from "./OperationalQualityEvidence";
import { resolveSimerClient } from "./OperationalScope";
import { mapPriority, normalizeDomainText } from "./TicketClassificationRules";
import { inferFinancialRoutine } from "./ClientSectorFinancialRoutine";
import { reportAdjustmentType } from "./ReportAdjustment";

export const releaseReviewDays = 14;
const dayMs = 86_400_000;
const unknownRoutine = "Rotina não informada";
const noArea = /^(?:simer|siagri|siagri simer|atendimento(?: ao cliente)?|suporte(?: simer)?|bds|outros?|nao informado|nao informada|nao classificado|nao classificada|nao se aplica|sem setor|sem servico|geral|-)$/;
const clean = (value?: string | null) => normalizeDomainText(value).replace(/\s+/g, " ");

export type SectorTicketInput = {
  movideskId: number; subject: string; client: string | null; createdDate: Date; status: string; baseStatus: string | null;
  category: string | null; cause: string | null; causeDetail?: string | null; urgency: string | null; owner: string | null; taskNumber: number | null;
  taskType?: string | null; taskStatus?: string | null; deliveredVersion?: string | null;
  businessArea: string | null; department: string | null; service: string | null;
  serviceFirstLevel: string | null; serviceSecondLevel: string | null; serviceThirdLevel: string | null;
  actions: readonly { description: string | null }[];
};

export type SectorTaskInput = {
  id: number; title: string; workItemType: string; state: string; client: string | null; participantClients: string | null;
  module: string | null; process: string | null; movideskTicket: number | null; participantMovideskTickets: string | null;
  azureClosedAt: Date | null; stateChangedAt?: Date | null; deliveredVersion: string | null; criticality: string | null; blockedProcess: boolean | null;
  tags?: string | null;
};

type Scope = { client: string; sector: string; from: string; to: string };
type Area = { key: string; label: string };
type SectorSource = "area" | "service" | "subject";
export type TicketKind = "support" | "bug" | "improvement" | "adaptation" | "other";
type EvolutionNature = "adaptation" | "improvement";
type NatureEvidence = { kind: EvolutionNature; source: "azure" | "movidesk"; evidence: string };
export const sectorKindLabels: Record<TicketKind, string> = {
  support: "Suporte", bug: "Bug", improvement: "Ajuste", adaptation: "Ajuste", other: "Outras / sem classificação",
};
export const sectorAdjustmentPeriodNote = "Ajustes entram pela conclusão oficial no período ou pela primeira abertura no recorte. O vínculo confirmado reúne chamado e tarefa.";
const isAdjustmentTicket = (kind: TicketKind) => kind === "improvement" || kind === "adaptation";
export const sectorEvidenceLabels = {
  reported: "Relato registrado", temporal: "Indício temporal",
} as const;
export const sectorScopeLabels = {
  ticket: "Atendimento do setor", module: "Cliente e módulo no Azure", process: "Cliente e rotina registrada no Azure",
} as const;
export const sectorRoutineSources = {
  service: "Serviço registrado", subject: "Assunto do chamado", unknown: "Rotina não informada",
} as const;
export const sectorConclusionSources = { closed: "Data de encerramento no Azure", state: "Última mudança para estado concluído no Azure" } as const;
export const sectorVersionSources = { azure: "Versão de entrega no Azure", movidesk: "Versão Entregue Task no Movidesk" } as const;

const supportCategories = new Set(["problema", "duvida", "incidente", "solicitacao de servico", "orientacao", "solucao de contorno"]);
const list = (value: string | null) => (value ?? "").split(/[;,|\r\n]+/).map(item => item.trim()).filter(Boolean);
const path = (value: string | null) => (value ?? "").split(/»|>|\s+\/\s+/).map(item => item.trim()).filter(Boolean);
const incomingBilling = { key: "faturamento de entrada", label: "Faturamento de entrada" };
const thirdPartyInvoice = { key: "importacao nf-e de terceiros", label: "Importação NF-e de terceiros" };
const generalBillingServices = new Set(["faturamento", "fiscal", "documentos fiscais", "documentos fiscais eletronicos"]);
const incomingTopic = /\bfaturamento (?:de )?entrada\b|\b(?:notas?|nfs?|nf ?es?) (?:(?:fiscal|fiscais) )?(?:de )?entrada\b|\bentrada (?:de |das? )?(?:notas?|nfs?|nf ?es?)\b/;
const outgoingBillingArea = /^faturamento (?:de )?saida$/;
const thirdPartyTopic = /\b(?:nf ?es?|notas? (?:fiscal|fiscais)) (?:de )?terceiros?\b/;
const words = (value: string) => clean(value).replace(/[^a-z0-9]+/g, " ").trim();

function billingArea(key: string): Area | null {
  const label = words(key);
  if (/^faturamento (?:de )?entrada(?: por transferencia)?$/.test(label)
    || /^(?:notas?|nfs?|nf ?es?) (?:(?:fiscal|fiscais) )?(?:de )?entrada$/.test(label)
    || /^entrada (?:de |das? )?(?:notas?(?: fiscal| fiscais)?|nfs?|nf ?es?)$/.test(label)) return incomingBilling;
  if (/^(?:(?:importacao|importador) (?:de )?)?(?:nf ?es?|notas? (?:fiscal|fiscais)) (?:de )?terceiros?$/.test(label)) {
    return thirdPartyInvoice;
  }
  return null;
}

function areaOf(value: string | null): Area | null {
  const label = value?.trim().replace(/^(?:área|area|setor|departamento)(?:\s*[:–-]\s*|\s+(?:de\s+)?)/i, "").trim();
  const key = clean(label);
  if (!label || !key || noArea.test(key)) return null;
  if (["financeiro", "financeira", "financas", "gestao financeira"].includes(key)) return { key: "financeiro", label: "Financeiro" };
  return billingArea(key) ?? { key, label };
}

export const reportSectorKey = (value: string) => areaOf(value)?.key ?? "";

function servicePaths(ticket: SectorTicketInput) {
  const reported = path(ticket.service);
  const hierarchy = [ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel]
    .flatMap(path);
  const specific = (values: string[]) => values.filter(value => areaOf(value)).length;
  return specific(reported) > specific(hierarchy) || (specific(reported) === specific(hierarchy) && reported.length > hierarchy.length)
    ? [reported, hierarchy] as const : [hierarchy, reported] as const;
}

function serviceModules(hierarchy: string[]) {
  const product = hierarchy.findIndex(value => /^(?:siagri )?simer$/.test(clean(value)));
  if (product < 0) return hierarchy;
  const afterProduct = hierarchy.slice(product + 1).filter(value => areaOf(value));
  // O Movidesk também apresenta a hierarquia do nível mais específico para o mais geral.
  return afterProduct.length ? afterProduct : hierarchy.slice(0, product).reverse();
}

function inferBillingSector(subject: string, declared: Area[], services: Area[]) {
  if (declared.some(area => [incomingBilling.key, thirdPartyInvoice.key].includes(area.key) || outgoingBillingArea.test(words(area.key)))
    || services.some(area => !generalBillingServices.has(area.key))) return null;
  const label = words(subject);
  if (incomingTopic.test(label)) return incomingBilling;
  if (thirdPartyTopic.test(label)) return thirdPartyInvoice;
  return null;
}

export function identifyTicketSector(ticket: SectorTicketInput) {
  const [hierarchy, alternative] = servicePaths(ticket);
  const preferredModules = serviceModules(hierarchy);
  const pathAreas = [preferredModules, serviceModules(alternative)].map(values => values.map(areaOf).filter(area => area !== null));
  const serviceAreas = pathAreas.flat();
  const declared = [areaOf(ticket.businessArea), areaOf(ticket.department)].filter(area => area !== null);
  const inferredSector = inferBillingSector(ticket.subject, declared, serviceAreas);
  const area = declared[0] ?? serviceAreas[0] ?? inferredSector;
  const sources = new Map<string, SectorSource>();
  for (const item of declared) sources.set(item.key, "area");
  for (const item of serviceAreas) if (!sources.has(item.key)) sources.set(item.key, "service");
  if (inferredSector && !sources.has(inferredSector.key)) sources.set(inferredSector.key, "subject");
  const choices = [
    ...declared, ...pathAreas.map(values => values[0]),
    ...serviceAreas.filter(item => item.key === incomingBilling.key || item.key === thirdPartyInvoice.key), inferredSector,
  ].filter((item): item is Area => Boolean(item));
  const registered = [...preferredModules].reverse().find(value => {
    const context = areaOf(value);
    return context && context.key !== area?.key && !(inferredSector && generalBillingServices.has(context.key));
  });
  const inferred = !registered ? inferredSector?.label ?? (area?.key === "financeiro" ? inferFinancialRoutine(ticket.subject) : null) : null;
  const routineSource: keyof typeof sectorRoutineSources = registered ? "service" : inferred ? "subject" : "unknown";
  return { area, choices, sources, routine: registered ?? inferred ?? unknownRoutine, routineSource, service: hierarchy.join(" » ") || null };
}

function taskSectors(task: SectorTaskInput) {
  const module = path(task.module).map(areaOf).find(area => area !== null);
  const processes = path(task.process);
  const billing = processes.map(value => billingArea(clean(value))).find(area => area !== null);
  const sectors: Array<{ area: Area; source: "module" | "process" }> = [];
  if (module) sectors.push({ area: module, source: "module" });
  else {
    const routine = inferFinancialRoutine(processes.at(-1));
    const financial = processes.some(value => areaOf(value)?.key === "financeiro") ||
      (routine && !["Títulos financeiros", "Adiantamentos"].includes(routine));
    if (financial) sectors.push({ area: { key: "financeiro", label: "Financeiro" }, source: "process" });
  }
  if (billing) sectors.push({ area: billing, source: "process" });
  return sectors;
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
    for (const area of identifyTicketSector(ticket).choices) options.set(area.key, area);
  }
  for (const task of tasks) {
    if (!declaredTaskKind(task.workItemType) || !isClientOfTask(task, client)) continue;
    for (const { area } of taskSectors(task)) if (!options.has(area.key)) options.set(area.key, area);
  }
  return [...options.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

function ticketKind(category: string | null): TicketKind {
  const label = clean(movideskTaskLabel(category));
  if (["bug", "defeito"].includes(label)) return "bug";
  const adjustment = reportAdjustmentType(category);
  if (adjustment) return adjustment === "evolution" ? "improvement" : adjustment;
  return supportCategories.has(label) ? "support" : "other";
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
  nature: NatureEvidence | null;
  closedAt: string | null; versions: string[]; ticketIds: number[]; scopeEvidence: keyof typeof sectorScopeLabels;
  blocked: boolean; active: boolean; missingDate: boolean;
  conclusionSource: keyof typeof sectorConclusionSources | null;
  versionSource: keyof typeof sectorVersionSources | null;
  conflictingVersion: boolean;
};

export function sectorTaskKindLabel(task: Pick<TaskRow, "kind">) {
  return task.kind === "Evolução" ? "Ajuste" : task.kind;
}
type Adjustment = { taskId: number | null; ticketIds: number[]; month: string; concluded: boolean };
type ReleaseCase = {
  ticketId: number; routine: string; openedAt: string; evidence: keyof typeof sectorEvidenceLabels;
  versions: string[]; taskIds: number[]; reason: string;
};
export type SectorGapKey = "critical" | "recurring" | "release" | "delivery" | "link" | "area";
type Gap = { key: SectorGapKey; title: string; count: number; ticketIds: number[]; taskIds: number[]; action: string };

function taskVersionFromTickets(tickets: SectorTicketInput[]) {
  const reported = tickets
    .filter(ticket => qualityTaskCompleted(movideskTaskLabel(ticket.taskStatus)))
    .map(ticket => versionsOf(ticket.deliveredVersion ?? null).sort())
    .filter(versions => versions.length);
  const variants = new Set(reported.map(versions => versions.join(",")));
  return { versions: variants.size === 1 ? reported[0]! : [], conflict: variants.size > 1 };
}

function movideskTaskLabel(value: string | null | undefined) {
  return (value ?? "").trim().replace(/^\d+\s*[-–.:]\s*/, "");
}

function natureFromWord(value: string | undefined): EvolutionNature | null {
  if (value === "adequacao") return "adaptation";
  if (value === "melhoria") return "improvement";
  return null;
}

function natureFromLabel(value: string | null | undefined) {
  const type = reportAdjustmentType(value);
  return type === "evolution" ? null : type;
}

function natureFromTitle(value: string) {
  const title = clean(movideskTaskLabel(value)).replace(/^(?:\[(?:simer|siagri simer|financeiro|produto)\]\s*)+/, "");
  const match = /^(?:(?:solicitacao|sugestao|pedido) de )?(?:\[(adequacao|melhoria)\]|(adequacao|melhoria)\b)/.exec(title);
  return natureFromWord(match?.[1] ?? match?.[2]);
}

function consistentNature(signals: NatureEvidence[]) {
  const first = signals[0];
  return first && signals.every(signal => signal.kind === first.kind) ? first : null;
}

function evolutionNature(task: SectorTaskInput, originTickets: SectorTicketInput[]) {
  const signals: NatureEvidence[] = list(task.tags ?? null).flatMap(tag => {
    const kind = natureFromLabel(tag);
    return kind ? [{ kind, source: "azure" as const, evidence: `Etiqueta “${tag}” na Evolução #${task.id} no Azure.` }] : [];
  });
  const titleKind = natureFromTitle(task.title);
  if (titleKind) signals.push({ kind: titleKind, source: "azure", evidence: `Natureza explícita no título da Evolução #${task.id} no Azure.` });
  if (signals.length) return consistentNature(signals);

  return consistentNature(originTickets.flatMap(ticket => {
    const typeKind = !ticket.taskNumber || ticket.taskNumber === task.id ? natureFromLabel(ticket.taskType) : null;
    const kind = typeKind ?? natureFromLabel(ticket.category);
    if (!kind) return [];
    const field = typeKind ? "Tipo Task" : "Categoria";
    return [{ kind, source: "movidesk", evidence: `${field} no atendimento de origem #${ticket.movideskId}.` }];
  }));
}

function inferTicketNature(ticket: SectorTicketInput, registeredKind: TicketKind, tasks: SectorTaskInput[], taskNatures: ReadonlyMap<number, NatureEvidence>) {
  if (registeredKind === "bug" || registeredKind === "adaptation" || registeredKind === "improvement") return null;
  if (tasks.some(task => declaredTaskKind(task.workItemType) === "Correção")) return null;

  const signals = tasks.flatMap(task => {
    const nature = taskNatures.get(task.id);
    return nature?.source === "azure" ? [nature] : [];
  });
  const typeKind = natureFromLabel(ticket.taskType);
  if (typeKind) signals.unshift({
    kind: typeKind, source: "movidesk", evidence: `Tipo Task “${movideskTaskLabel(ticket.taskType)}” no Movidesk.`,
  });
  return consistentNature(signals);
}

function reviewCategory(ticket: SectorTicketInput, kind: TicketKind, tasks: SectorTaskInput[]) {
  const kinds = new Set(tasks.map(task => declaredTaskKind(task.workItemType)).filter(Boolean));
  const evolutive = kind === "improvement" || kind === "adaptation";
  if (kinds.size > 1) return { label: "Revisar natureza", evidence: "O Azure registra Correção e Evolução vinculadas ao chamado." };
  if (kinds.has("Correção") && kind !== "bug") {
    return { label: "Revisar como possível bug", evidence: "O Azure registra uma Correção vinculada. Conferir a categoria no Movidesk." };
  }
  if (kinds.has("Evolução") && !evolutive) {
    return { label: "Conferir demanda evolutiva", evidence: "O Azure registra uma Evolução vinculada. Conferir a categoria no Movidesk." };
  }
  const taskType = movideskTaskLabel(ticket.taskType);
  const declared = ticketKind(taskType);
  const suggested = declaredTaskKind(taskType) === "Correção" || clean(taskType) === "correcao" ? "bug" : declared;
  if (suggested !== kind && (suggested === "bug" || suggested === "improvement" || suggested === "adaptation")) {
    return { label: `Conferir possível ${sectorKindLabels[suggested].toLocaleLowerCase("pt-BR")}`,
      evidence: `O campo Tipo Task no Movidesk registra "${taskType}". Conferir a categoria do atendimento.` };
  }
  if (kind === "bug") return kinds.has("Correção")
    ? { label: "Bug com Correção vinculada", evidence: "Categoria do Movidesk e natureza da tarefa no Azure." }
    : { label: "Bug registrado", evidence: "Categoria Bug no Movidesk. Vínculo com Correção a conferir." };
  if (evolutive) return kinds.has("Evolução")
    ? { label: `${sectorKindLabels[kind]} com Evolução vinculada`, evidence: "Categoria do Movidesk e natureza da tarefa no Azure." }
    : { label: `${sectorKindLabels[kind]} registrada`, evidence: "Categoria registrada no Movidesk. Encaminhamento ao Azure a conferir quando aplicável." };

  const subject = clean(ticket.subject);
  if (/^\s*(?:solicitacao|sugestao|pedido)\s+(?:de\s+)?(?:melhoria|evolucao)\b/.test(subject)) {
    return { label: "Revisar como possível melhoria", evidence: "O assunto registra um pedido de melhoria. Conferir a classificação." };
  }
  if (/^\s*(?:(?:solicitacao|pedido)\s+(?:de\s+)?)?adequacao\b/.test(subject)) {
    return { label: "Revisar como possível adequação", evidence: "O assunto registra um pedido de adequação. Conferir a classificação." };
  }
  if (/^\s*(?:bug|defeito)\b/.test(subject)) {
    return { label: "Revisar como possível bug", evidence: "O assunto indica bug ou defeito. Conferir a classificação e o vínculo." };
  }
  return null;
}

function prepareTicket(
  ticket: SectorTicketInput,
  tasks: SectorTaskInput[],
  taskNatures: ReadonlyMap<number, NatureEvidence>,
  { area, routine, routineSource, service }: ReturnType<typeof identifyTicketSector>,
  sectorSource: SectorSource,
) {
  const registeredKind = ticketKind(ticket.category);
  const validTasks = tasks.filter(task => qualityTaskActive(task.state) || qualityTaskCompleted(task.state));
  const classification = inferTicketNature(ticket, registeredKind, validTasks, taskNatures);
  const kind = classification?.kind ?? registeredKind;
  const priorities = [ticket.urgency, ...validTasks.map(task => task.criticality)];
  const priority = priorities.some(value => /\b(?:critic[oa]|p1)\b/.test(clean(value))) ? "P1" as const : mapPriority(...priorities);
  const blockedBy = tasks.filter(task => task.blockedProcess === true && qualityTaskActive(task.state)).map(task => task.id);
  const movement = evidenceText(ticket);
  const blockedText = movement.some(value => !/\b(?:nao (?:esta|ficou|houve)|sem impacto|desbloquead[oa])\b/.test(value) && blockedInMovidesk.test(value));
  const impact = blockedBy.length ? "Processo bloqueado no Azure" : blockedText ? "Bloqueio relatado no Movidesk" : null;
  return {
    id: ticket.movideskId, subject: ticket.subject, openedAt: ticket.createdDate.toISOString(),
    month: coordinationMonthKey(ticket.createdDate), category: ticket.category, kind,
    classificationEvidence: classification?.evidence ?? null,
    classificationReview: classification ? null : reviewCategory(ticket, registeredKind, validTasks),
    status: ticket.status, open: qualityTicketOpen(ticket), area: area?.label ?? null, sectorSource, routine, routineSource, service,
    owner: ticket.owner, cause: ticket.cause, priority, impact,
    declaredTaskId: ticket.taskNumber, taskIds: tasks.map(task => task.id),
    movideskTaskType: ticket.taskType ?? null, movideskTaskStatus: ticket.taskStatus ?? null,
    movideskTaskVersions: versionsOf(ticket.deliveredVersion ?? null),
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

function buildAdjustments(tickets: TicketRow[], tasks: TaskRow[], concluded: TaskRow[]): Adjustment[] {
  type DatedAdjustment = Omit<Adjustment, "month"> & { at: string };
  const byTask = new Map<number, DatedAdjustment>();
  const byTicket = new Map<number, DatedAdjustment>();
  const eligibleTaskIds = new Set(tasks
    .filter(task => task.kind === "Evolução" && (task.active || task.closedAt || task.missingDate))
    .map(task => task.id));

  for (const task of concluded) {
    if (task.kind === "Evolução" && task.closedAt) {
      byTask.set(task.id, { taskId: task.id, ticketIds: [...task.ticketIds], at: task.closedAt, concluded: true });
    }
  }
  for (const ticket of tickets) {
    if (!isAdjustmentTicket(ticket.kind)) continue;
    const linkedIds = ticket.taskIds.filter(id => eligibleTaskIds.has(id));
    if (!linkedIds.length) {
      byTicket.set(ticket.id, { taskId: null, ticketIds: [ticket.id], at: ticket.openedAt, concluded: false });
    }
    for (const id of linkedIds) {
      const existing = byTask.get(id);
      if (!existing) {
        byTask.set(id, { taskId: id, ticketIds: [ticket.id], at: ticket.openedAt, concluded: false });
        continue;
      }
      if (!existing.ticketIds.includes(ticket.id)) existing.ticketIds.push(ticket.id);
      if (!existing.concluded && ticket.openedAt < existing.at) existing.at = ticket.openedAt;
    }
  }
  return [...byTask.values(), ...byTicket.values()]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ at, ...adjustment }) => ({ ...adjustment, month: coordinationMonthKey(new Date(at)) }));
}

export function buildClientSectorReport(scope: Scope, allTickets: SectorTicketInput[], allTasks: SectorTaskInput[], now = new Date()) {
  const start = coordinationDateBoundary(scope.from)!;
  const end = coordinationDateBoundary(scope.to, true)!;
  const endTime = Math.min(now.getTime(), end.getTime());
  const inPeriod = (date: Date) => date >= start && date.getTime() <= endTime;
  const clientTickets = allTickets.filter(ticket => resolveSimerClient(ticket.client) === scope.client);
  const ticketsById = new Map(clientTickets.map(ticket => [ticket.movideskId, ticket]));
  const sectorKey = reportSectorKey(scope.sector);
  const ticketContexts = clientTickets.map(ticket => ({ ticket, context: identifyTicketSector(ticket) }));
  const sectorTickets = new Map(ticketContexts.flatMap(({ ticket, context }) => {
    const source = context.sources.get(sectorKey);
    return source ? [[ticket.movideskId, { context, source }] as const] : [];
  }));
  const explicitLinks = new Map<number, number[]>();
  for (const ticket of clientTickets) {
    if (ticket.taskNumber) explicitLinks.set(ticket.taskNumber, [...(explicitLinks.get(ticket.taskNumber) ?? []), ticket.movideskId]);
  }
  const taskLinks = new Map<number, SectorTaskInput[]>();
  const taskNatures = new Map<number, NatureEvidence>();
  const tasks: TaskRow[] = [];
  for (const task of allTasks) {
    const kind = declaredTaskKind(task.workItemType);
    if (!kind) continue;
    const reverse = taskTicketIds(task).filter(id => ticketsById.has(id));
    const direct = isClientOfTask(task, scope.client);
    // Uma referência unilateral para tarefa de outra conta exige confirmação no lado Azure.
    const linked = [...new Set([...reverse, ...(direct ? explicitLinks.get(task.id) ?? [] : [])])];
    const ticketIds = linked.filter(id => sectorTickets.has(id));
    const sector = taskSectors(task).find(entry => entry.area.key === sectorKey);
    const scopeEvidence = ticketIds.length ? "ticket" : sector?.source;
    if (!scopeEvidence || (!ticketIds.length && (!direct || linked.length))) continue;
    const originTickets = ticketIds.map(id => ticketsById.get(id)!).filter(ticket =>
      ticket.createdDate.getTime() <= endTime && (ticket.movideskId === task.movideskTicket || ticket.taskNumber === task.id),
    );
    const nature = kind === "Evolução" ? evolutionNature(task, originTickets) : null;
    if (nature) taskNatures.set(task.id, nature);
    for (const id of ticketIds) taskLinks.set(id, [...(taskLinks.get(id) ?? []), task]);
    const complete = qualityTaskCompleted(task.state);
    const official = task.azureClosedAt ?? task.stateChangedAt ?? null;
    const closedAt = complete && official && official <= now ? official.toISOString() : null;
    const conclusionSource = closedAt ? (task.azureClosedAt ? "closed" : "state") : null;
    const azureVersions = versionsOf(task.deliveredVersion);
    const movidesk = taskVersionFromTickets(ticketIds.flatMap(id => {
      const ticket = ticketsById.get(id)!;
      return ticket.taskNumber === task.id && ticket.createdDate <= now ? [ticket] : [];
    }));
    const versions = azureVersions.length ? azureVersions : movidesk.versions;
    const versionSource = azureVersions.length ? "azure" : versions.length ? "movidesk" : null;
    const conflictingVersion = movidesk.conflict || (azureVersions.length > 0 && movidesk.versions.some(version => !azureVersions.includes(version)));
    const linkedRoutines = [...new Set(ticketIds.map(id => sectorTickets.get(id)!.context.routine).filter(routine => routine !== unknownRoutine))];
    tasks.push({
      id: task.id, title: task.title, kind, nature, state: task.state,
      process: path(task.process).at(-1) ?? (linkedRoutines.length === 1 ? linkedRoutines[0]! : null),
      ticketIds, closedAt, versions, scopeEvidence,
      conclusionSource, versionSource, conflictingVersion,
      blocked: task.blockedProcess === true, active: qualityTaskActive(task.state), missingDate: complete && !closedAt,
    });
  }
  const rows = clientTickets.flatMap(ticket => {
    const match = sectorTickets.get(ticket.movideskId);
    return match && ticket.createdDate.getTime() <= endTime
      ? [prepareTicket(ticket, taskLinks.get(ticket.movideskId) ?? [], taskNatures, match.context, match.source)]
      : [];
  });
  const tickets = rows.filter(row => new Date(row.openedAt) >= start);
  const beforePeriod = rows.filter(row => new Date(row.openedAt) < start && row.open);
  const ticketSet = new Set(tickets.map(row => row.id));
  const operationalTasks = tasks.filter(task => task.ticketIds.some(id => ticketSet.has(id)));
  const periodTasks = tasks.filter(task => task.closedAt && inPeriod(new Date(task.closedAt)))
    .sort((a, b) => b.closedAt!.localeCompare(a.closedAt!) || a.id - b.id);
  const adjustments = buildAdjustments(tickets, tasks, periodTasks);
  const adjustmentsByMonth = new Map<string, number>();
  for (const adjustment of adjustments) {
    adjustmentsByMonth.set(adjustment.month, (adjustmentsByMonth.get(adjustment.month) ?? 0) + 1);
  }
  const deliveries = periodTasks.filter(task => task.versions.length);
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
  const themes = new Map<string, { routine: string; ticketIds: number[]; open: number; inferred: number }>();
  const openings = new Map<string, { total: number } & Record<TicketKind, number>>();
  const monthDeliveries = new Map<string, { corrections: number; evolutions: number }>();
  for (const ticket of tickets) {
    const key = clean(ticket.routine);
    const theme = themes.get(key) ?? { routine: ticket.routine, ticketIds: [], open: 0, inferred: 0 };
    theme.ticketIds.push(ticket.id);
    theme.open += Number(ticket.open);
    theme.inferred += Number(ticket.routineSource === "subject");
    themes.set(key, theme);
    const category = clean(ticket.category);
    const group = categoryLabels.get(category) ?? { label: ticket.category ?? "Sem categoria", ticketIds: [] };
    group.ticketIds.push(ticket.id);
    categoryLabels.set(category, group);
    const month = openings.get(ticket.month) ?? { total: 0, support: 0, bug: 0, improvement: 0, adaptation: 0, other: 0 };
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
    month, ...(openings.get(month) ?? { total: 0, support: 0, bug: 0, improvement: 0, adaptation: 0, other: 0 }),
    ...(monthDeliveries.get(month) ?? { corrections: 0, evolutions: 0 }),
    adjustments: adjustmentsByMonth.get(month) ?? 0,
  }));
  const unclassifiedArea = ticketContexts.filter(({ ticket, context }) => inPeriod(ticket.createdDate) && !context.area).length;
  const otherTaskIds = new Set(allTasks.filter(task => !declaredTaskKind(task.workItemType)).map(task => task.id));
  const unverifiedLinks = tickets.filter(ticket => ticket.declaredTaskId
    && !ticket.taskIds.includes(ticket.declaredTaskId) && !otherTaskIds.has(ticket.declaredTaskId));
  const taskClaims = unverifiedLinks.map(ticket => ({
    ticketId: ticket.id, taskId: ticket.declaredTaskId!, category: ticket.category, kind: ticket.kind, routine: ticket.routine,
    type: ticket.movideskTaskType, status: ticket.movideskTaskStatus, versions: ticket.movideskTaskVersions,
    closedInMovidesk: qualityTaskCompleted(movideskTaskLabel(ticket.movideskTaskStatus)),
  }));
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
    scope, generatedAt: now.toISOString(), observedThrough, releaseReviewDays, adjustmentPeriodNote: sectorAdjustmentPeriodNote,
    summary: {
      opened: tickets.length, support: tickets.filter(ticket => ticket.kind === "support").length,
      bug: tickets.filter(ticket => ticket.kind === "bug").length,
      improvement: tickets.filter(ticket => ticket.kind === "improvement").length,
      adaptation: tickets.filter(ticket => ticket.kind === "adaptation").length,
      open: pending.length, earlierOpen: beforePeriod.length, criticalOpen: criticalOpen.length,
      corrections: deliveries.filter(task => task.kind === "Correção").length,
      evolutions: deliveries.filter(task => task.kind === "Evolução").length,
      evolutionsConcluded: periodTasks.filter(task => task.kind === "Evolução").length,
      adjustments: adjustments.length,
      recurrenceGroups: similar.length, releaseCases: releaseCases.length, unclassifiedArea,
    },
    tickets, pending, critical, deliveries, concludedInPeriod: periodTasks, adjustments, monthly, releaseCases, gaps, taskClaims,
    coverage: {
      withoutVersion: withoutVersion.length, withoutConclusionDate: missingDate.length, unverifiedLinks: unverifiedLinks.length,
      conflictingVersion: periodTasks.filter(task => task.conflictingVersion).length,
      sectorBySubject: tickets.filter(ticket => ticket.sectorSource === "subject").length,
      routineBySubject: tickets.filter(ticket => ticket.routineSource === "subject").length,
      unknownRoutine: tickets.filter(ticket => ticket.routineSource === "unknown").length,
      movideskCompletedWithoutConfirmation: new Set(taskClaims.filter(task => task.closedInMovidesk && task.versions.length).map(task => task.taskId)).size,
    },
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

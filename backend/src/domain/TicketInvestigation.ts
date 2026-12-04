import { deliveryVersions } from "./AzureDeliveryVersion";
import { resolveSimerClient } from "./OperationalScope";
import { normalizeDomainText } from "./TicketClassificationRules";

const commonWords = new Set([
  "agora", "ainda", "ajuda", "apos", "assim", "atendimento", "chamado", "cliente", "como", "conforme",
  "consultar", "correcao", "depois", "duvida", "erro", "esta", "estava", "falha", "favor", "fazer", "fica",
  "ficou", "hoje", "mais", "ocorre", "onde", "para", "pela", "pelo", "problema", "protocolo", "quando",
  "quero", "rotina", "segue", "sendo", "siagri", "simer", "sistema", "solicitacao", "sobre", "suporte",
  "tarefa", "tela", "teste", "ticket", "versao",
]);
const technicalTerms = new Set(["api", "cfop", "cst", "cte", "icms", "nfe", "nfse", "pix", "pis", "sped", "ted", "xml"]);
const acronymVariants: Record<string, string> = { cte: "ct-e", nfe: "nf-e", nfse: "nfs-e" };
const genericLabels = new Set([
  "", "atendimento", "atendimento ao cliente", "geral", "nao classificado", "nao identificada",
  "nao identificado", "nao informada", "nao informado", "nao se aplica", "outras", "outros",
  "sem causa", "sem servico", "siagri", "siagri simer", "simer", "suporte", "suporte simer",
]);

type ServiceFields = {
  service?: string | null;
  serviceFirstLevel?: string | null;
  serviceSecondLevel?: string | null;
  serviceThirdLevel?: string | null;
};

export type InvestigationMatchTicket = ServiceFields & {
  movideskId: number;
  subject: string;
  client: string | null;
  category: string | null;
  cause: string | null;
  deliveredVersion: string | null;
  taskNumber: number | null;
  createdDate: Date;
};

export const investigationLabel = (value?: string | null) =>
  normalizeDomainText(value).replace(/[^a-z0-9]+/g, " ").trim();

export const hasInvestigationValue = (value?: string | null) => !genericLabels.has(investigationLabel(value));

export function investigationService(ticket: ServiceFields) {
  return [ticket.serviceThirdLevel, ticket.service, ticket.serviceSecondLevel, ticket.serviceFirstLevel]
    .flatMap(value => value?.split(/»|>|\s+\/\s+/).reverse() ?? [])
    .map(value => value.trim())
    .find(hasInvestigationValue) ?? null;
}

const investigationClient = (value: string | null) => resolveSimerClient(value) ?? investigationLabel(value);

function subjectTerms(subject: string) {
  const terms = new Map<string, string>();
  for (const raw of subject.slice(0, 600).match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []) {
    const normalized = normalizeDomainText(raw).replace(/-/g, "");
    const term = !technicalTerms.has(normalized) && /[aeo]s$/.test(normalized) ? normalized.slice(0, -1) : normalized;
    if (!/[a-z]/.test(term) || commonWords.has(term) || (term.length < 4 && !technicalTerms.has(term))) continue;
    if (!terms.has(term)) terms.set(term, raw);
  }
  return terms;
}

export function investigationSearchTerms(subject: string) {
  const terms = [...subjectTerms(subject).entries()].slice(0, 12);
  return [...new Set(terms.flatMap(([term, raw]) => {
    const lower = raw.toLocaleLowerCase("pt-BR");
    const singular = term === normalizeDomainText(lower).replace(/-/g, "") ? lower : lower.slice(0, -1);
    return [singular, term, acronymVariants[term]].filter((value): value is string => Boolean(value));
  }))];
}

export function rankInvestigationCases<T extends InvestigationMatchTicket>(ticket: InvestigationMatchTicket, candidates: T[]) {
  const terms = subjectTerms(ticket.subject);
  const service = investigationLabel(investigationService(ticket));
  const client = investigationClient(ticket.client);
  const category = investigationLabel(ticket.category);
  const cause = investigationLabel(ticket.cause);
  const versions = new Set(deliveryVersions(ticket.deliveredVersion));

  return candidates.flatMap(item => {
    if (item.movideskId === ticket.movideskId) return [];
    const itemTerms = subjectTerms(item.subject);
    const matchedTerms = [...terms].flatMap(([term, raw]) => itemTerms.has(term) ? [raw] : []);
    const itemService = investigationService(item);
    const sameClient = Boolean(client && investigationClient(item.client) === client);
    const sameService = Boolean(service && investigationLabel(itemService) === service);
    const sameCause = hasInvestigationValue(ticket.cause) && investigationLabel(item.cause) === cause;
    const sharedTask = Boolean(ticket.taskNumber && item.taskNumber === ticket.taskNumber);
    if (!sharedTask && matchedTerms.length < 2 && !(matchedTerms.length && (sameService || sameCause))) return [];

    const sharedVersions = deliveryVersions(item.deliveredVersion).filter(version => versions.has(version));
    const signals = [
      { key: "subject", label: "Termos do assunto", weight: Math.min(30, matchedTerms.length * 7), matched: matchedTerms.length > 0, detail: matchedTerms.join(", ") },
      { key: "service", label: "Mesmo serviço", weight: 18, matched: sameService, detail: itemService },
      { key: "cause", label: "Mesma causa registrada", weight: 10, matched: sameCause, detail: item.cause },
      { key: "category", label: "Mesma categoria", weight: 7, matched: hasInvestigationValue(ticket.category) && investigationLabel(item.category) === category, detail: item.category },
      { key: "client", label: "Mesmo cliente", weight: 7, matched: sameClient, detail: item.client },
      { key: "version", label: "Versão de entrega em comum", weight: 8, matched: sharedVersions.length > 0, detail: sharedVersions.join(", ") },
      { key: "task", label: "Mesma tarefa informada", weight: 20, matched: sharedTask, detail: item.taskNumber ? `#${item.taskNumber}` : null },
    ];
    const matched = signals.filter(signal => signal.matched);
    const score = matched.reduce((total, signal) => total + signal.weight, 0);
    const strong = sharedTask || (matchedTerms.length >= 2 && (sameService || sameCause || (matchedTerms.length >= 3 && matchedTerms.length === terms.size)));
    return [{
      ...item, score, sameClient, strong, matchedTerms, itemService, signals,
      reasons: matched.map(signal => signal.label),
    }];
  }).sort((a, b) => Number(b.strong) - Number(a.strong) || b.score - a.score
    || b.createdDate.getTime() - a.createdDate.getTime() || b.movideskId - a.movideskId);
}

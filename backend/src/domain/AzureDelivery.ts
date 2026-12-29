import { normalizeDomainText } from "./TicketClassificationRules";

type Source = { workItemType?: string | null; iterationPath?: string | null; slaLimit?: Date | null };

export function isEvolution(type?: string | null) {
  return normalizeDomainText(type).replace(/^\d+\s*[-–.:]\s*/, "") === "evolucao";
}

// Iteration representa o escopo de planejamento. Não converter o fim do trimestre em vencimento.
export function deliveryScope(item: Source): string | null {
  if (!isEvolution(item.workItemType)) return null;
  const parts = (item.iterationPath ?? "").split(/[\\/]/).map(s => s.trim()).filter(Boolean);
  const leaf = parts.at(-1);
  if (!leaf || /^(simer|backlog|sem escopo|sem iteracao|nao definido|a definir|-)$/i.test(normalizeDomainText(leaf)))
    return "Sem escopo definido";
  const year = parts.join(" ").match(/\b20\d{2}\b/g)?.at(-1);
  const quarter = /^(?:([1-4])\s*[º°oª]?\s*(?:tri(?:mestre)?|t)|[qt]\s*([1-4]))(?:\s*[-/.]?\s*(?:de\s*)?20\d{2})?$/i.exec(leaf);
  if (quarter) return (quarter[1] ?? quarter[2]) + "º trimestre" + (year ? " de " + year : "");
  return year && !leaf.includes(year) ? leaf + " · " + year : leaf;
}

export function taskTiming(item: Source) {
  const scope = deliveryScope(item);
  return scope ? { deliveryScope: scope, sla: null } : { sla: item.slaLimit ?? null };
}

export function withDeliveryScope<T extends Source>(item: T) {
  const scope = deliveryScope(item);
  return scope ? { ...item, deliveryScope: scope, ...("slaLimit" in item ? { slaLimit: null } : {}) } : item;
}

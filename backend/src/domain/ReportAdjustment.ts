import { normalizeDomainText } from "./TicketClassificationRules";

export function reportAdjustmentType(value?: string | null) {
  const label = normalizeDomainText(value?.trim().replace(/^\d+\s*[-–.:]\s*/, "")).replace(/\s+/g, " ");
  if (["ajuste", "solicitacao de ajuste", "evolucao", "solicitacao de evolucao"].includes(label)) return "evolution" as const;
  const match = /^(?:(?:solicitacao|sugestao|pedido) de )?(adequacao|melhoria)(?: (?:legal|fiscal|legislativa|normativa|regulatoria|tributaria))?$/.exec(label);
  if (!match) return null;
  return match[1] === "adequacao" ? "adaptation" as const : "improvement" as const;
}

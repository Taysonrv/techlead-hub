import { normalizeDomainText } from "./TicketClassificationRules";

export const REPORT_ADJUSTMENT_LABEL = "Ajuste";

export function reportAdjustmentType(value?: string | null) {
  const label = normalizeDomainText(value?.trim().replace(/^\d+\s*[-–.:]\s*/, "")).replace(/\s+/g, " ");
  if (/^(?:solicitacao de )?(?:ajustes?|evoluc(?:ao|oes))$/.test(label)) return "evolution" as const;
  const match = /^(?:(?:solicitacao|sugestao|pedido) de )?(adequac(?:ao|oes)|melhorias?)(?: (?:legal|fiscal|legislativa|normativa|regulatoria|tributaria))?$/.exec(label);
  if (!match) return null;
  return match[1]?.startsWith("adequac") ? "adaptation" as const : "improvement" as const;
}

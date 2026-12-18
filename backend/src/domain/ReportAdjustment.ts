import { normalizeDomainText } from "./TicketClassificationRules";

export const REPORT_ADJUSTMENT_LABEL = "Ajuste";

export function reportAdjustmentType(value?: string | null) {
  const label = normalizeDomainText(value?.trim().replace(/^\d+\s*[-–.:]\s*/, "")).replace(/\s+/g, " ");
  if (/^(?:solicitacao de )?(?:ajustes?|evoluc(?:ao|oes))$/.test(label)) return "evolution" as const;
  const match = /^(?:(?:solicitacao|sugestao|pedido) de )?(adequac(?:ao|oes)|melhorias?)(?: (?:legal|fiscal|legislativa|normativa|regulatoria|tributaria))?$/.exec(label);
  if (!match) return null;
  return match[1]?.startsWith("adequac") ? "adaptation" as const : "improvement" as const;
}

// Somente um rótulo inicial é evidência. "Erro após melhoria" não muda a natureza do chamado.
export function adjustmentTitleType(value?: string | null) {
  const title = normalizeDomainText(value?.trim().replace(/^\d+\s*[-–.:]\s*/, ""))
    .replace(/\s+/g, " ").replace(/^(?:\[(?:simer|siagri simer|financeiro|produto)\]\s*)+/, "");
  const match = /^(?:(?:solicitacao|sugestao|pedido) de )?(?:\[(adequacao|melhoria)\]|(adequacao|melhoria)\b)/.exec(title);
  const word = match?.[1] ?? match?.[2];
  return word === "adequacao" ? "adaptation" : word === "melhoria" ? "improvement" : null;
}

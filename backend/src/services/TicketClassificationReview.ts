import { normalizeOperationalText } from "../domain/OperationalLifecycleRules";

type ClassificationReview = {
  suggestedCategory: "Problema" | "Dúvida";
  confidence: "ALTA";
  evidence: string[];
  reason: string;
};

type TicketForReview = { subject: string; category: string | null; rawData?: unknown };
const signals = {
  Problema: [
    [/\b(?:mensagem de erro|exception|stack trace|erro ao (?:gravar|salvar|abrir|emitir|processar)|falha ao)\b/, "Relato explícito de erro na execução"],
    [/\b(?:comportamento esperado|resultado incorreto|nao deveria|deveria (?:gravar|salvar|calcular|exibir)|valor (?:incorreto|divergente))\b/, "Descrição de uma divergência ou do resultado esperado"],
  ],
  Dúvida: [
    [/\b(?:como (?:fazer|realizar|funciona|cadastrar|emitir|consultar)|onde (?:fica|localizo|encontro)|qual (?:o )?procedimento)\b/, "Pergunta sobre o uso de uma rotina"],
    [/\b(?:gostaria de saber|pode(?:m)? orientar|solicito orientacao|preciso de orientacao|podem explicar)\b/, "Pedido explícito de orientação"],
  ],
} as const;

export function reviewTicketClassification(ticket: TicketForReview): ClassificationReview | null {
  const category = normalizeOperationalText(ticket.category);
  if (category !== "problema" && category !== "duvida") return null;
  const raw = ticket.rawData as { actions?: unknown } | null | undefined;
  const publicDescriptions = Array.isArray(raw?.actions) ? raw.actions
    .filter(action => action?.type === 2 && !action.isDeleted && typeof action.description === "string")
    .slice(-5).map(action => action.description) : [];
  const context = normalizeOperationalText([ticket.subject, ...publicDescriptions].join(" "));
  const suggestedCategory = category === "problema" ? "Dúvida" : "Problema";
  const currentCategory = category === "problema" ? "Problema" : "Dúvida";
  if (signals[currentCategory].some(([pattern]) => pattern.test(context))) return null;
  const evidence = signals[suggestedCategory].filter(([pattern]) => pattern.test(context)).map(([, label]) => label);
  if (evidence.length < 2) return null;
  return {
    suggestedCategory,
    confidence: "ALTA",
    evidence,
    reason: `O assunto e as ações públicas sustentam a revisão de ${currentCategory} para ${suggestedCategory}.`,
  };
}

import { detailDrawerPaperSx } from "../../theme/layoutTokens";

export const qualityGroups = {
  prazo: { label: "Prazos e retorno", light: "#9a550f", dark: "#f0b66a" },
  fluxo: { label: "Fluxo e entrega", light: "#375ea9", dark: "#91b8ff" },
  vinculos: { label: "Vínculos", light: "#6d4ead", dark: "#bbabf2" },
  classificacao: { label: "Classificação", light: "#426583", dark: "#a4bfd7" },
  continuidade: { label: "Continuidade", light: "#3c6872", dark: "#92c4d0" },
  servico: { label: "Serviço", light: "#52629b", dark: "#aab8f4" },
  experiencia: { label: "Experiência", light: "#9b4b68", dark: "#eda5be" },
};

export const qualityMetrics = [
  { key: "firstResponseOverdue", label: "Primeira resposta em atraso", group: "prazo", rule: "Atendimento público e ativo, com prazo de primeira resposta vencido no Movidesk e sem resposta registrada." },
  { key: "ticketClosedTaskOpen", label: "Atendimento encerrado com Tarefa ativa", group: "fluxo", rule: "Atendimento encerrado com Correção ou Evolução principal ainda em andamento, sem outros atendimentos ativos dependentes." },
  { key: "ticketOpenTaskWithoutDelivery", label: "Correção concluída sem entrega", group: "fluxo", rule: "Correção principal concluída e sem versão de entrega registrada, vinculada a atendimento aberto." },
  { key: "danglingTaskTickets", label: "Tarefa não localizada no Hub", group: "vinculos", rule: "O atendimento ativo registra um ID de Tarefa que ainda não consta na base Azure sincronizada do Hub." },
  { key: "ticketOpenTaskFinished", label: "Entrega a revisar", group: "fluxo", rule: "Atendimento ativo com a Tarefa principal concluída e versão registrada. Exclui espera por validação ou retorno e atendimentos pausados." },
  { key: "problemWithoutCause", label: "Problema sem causa", group: "classificacao", rule: "Atendimento ativo classificado como Problema, com Causa em branco ou não informada." },
  { key: "doubtWithoutReason", label: "Dúvida sem motivo", group: "classificacao", rule: "Atendimento ativo classificado como Dúvida, com Motivo em branco ou não informado." },
  { key: "withoutCategory", label: "Atendimento sem categoria", group: "classificacao", rule: "Atendimento ativo com Categoria em branco ou não informada." },
  { key: "withoutService", label: "Atendimento sem serviço", group: "servico", rule: "Atendimento ativo com Serviço e níveis da hierarquia em branco ou não informados." },
  { key: "awaitingReturnOverdue", label: "Retorno do cliente há 3 dias ou mais", group: "prazo", rule: "O status atual aguarda retorno do cliente e nenhum movimento foi registrado nas últimas 72 horas." },
  { key: "reopenedTickets", label: "Atendimentos reabertos", group: "continuidade", rule: "Atendimento ativo com reabertura registrada no Movidesk." },
  { key: "excessiveOwnerHandoffs", label: "Muitas trocas de responsável", group: "continuidade", rule: "Atendimento ativo com três ou mais trocas entre responsáveis distintos." },
  { key: "lowSatisfaction", label: "Baixa satisfação", group: "experiencia", rule: "A última avaliação válida do atendimento ativo no Movidesk foi 1 ou 2 de 5." },
  { key: "suspectedClassification", label: "Categoria a validar", group: "classificacao", rule: "Ao menos dois indícios no assunto ou nas ações públicas sustentam a revisão da categoria atual." },
  { key: "genericSimerService", label: "Serviço SIMER genérico", group: "servico", rule: "A hierarquia contém apenas níveis genéricos do SIMER, sem uma rotina específica." },
  { key: "suspectedServiceMismatch", label: "Serviço a validar", group: "servico", rule: "O assunto sustenta, com alta confiança, uma rotina diferente da que está informada. A sugestão exige validação do analista." },
  { key: "clientMismatch", label: "Cliente divergente", group: "vinculos", rule: "O cliente do atendimento difere dos clientes reconhecidos no vínculo principal de Correção ou Evolução." },
  { key: "supportLinkDivergence", label: "Vínculo conflitante de APOIO", group: "vinculos", rule: "O APOIO aponta para um atendimento ativo que registra outro APOIO ativo como vínculo no Movidesk." },
  { key: "duplicatedMovideskLinks", label: "Vínculo principal ambíguo", group: "vinculos", rule: "Há duas ou mais Tarefas principais ativas do mesmo tipo para um atendimento sem ID de Tarefa no Movidesk." },
  { key: "activeTaskWithVersion", label: "Tarefa ativa com versão de entrega", group: "fluxo", rule: "Correção ou Evolução ativa vinculada a um atendimento, com versão de entrega registrada no Azure." },
] as const;

export const historicalQualityMetric = {
  key: "completedWithoutVersion", label: "Correções concluídas sem versão registrada",
  rule: "Correções concluídas no Azure sem versão de entrega e sem atendimento ativo identificado.",
} as const;

export const qualityIssueDefinitions = [...qualityMetrics, historicalQualityMetric];
export const qualityIssueLabels = Object.fromEntries(qualityIssueDefinitions.map(({ key, label }) => [key, label]));
export const qualityDrawerPaper = {
  ...detailDrawerPaperSx, backgroundImage: "none", bgcolor: "background.paper",
  "& > .MuiStack-root": { minWidth: 0 },
} as const;
export const qualityNumber = new Intl.NumberFormat("pt-BR");
export const qualityDate = (value: string) => value.slice(0, 10).split("-").reverse().join("/");
export const qualityDateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export function qualityWorkItemRoute(type: string) {
  const normalized = type.toLocaleLowerCase("pt-BR");
  return normalized.includes("apoio") ? "/apoios" : normalized.includes("evolu") ? "/evolucoes" : "/correcoes";
}

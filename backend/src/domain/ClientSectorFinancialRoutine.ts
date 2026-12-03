import { normalizeDomainText } from "./TicketClassificationRules";

const financeRoutines: ReadonlyArray<[string, RegExp]> = [
  ["Acerto de conta", /\bacertos?\s+(?:(?:de|das?)\s+)?contas?\b|\bacertos?\s+(?:de\s+)?compensacao\b|\bcentral\s+certo\s+de\s+contas?\b/],
  ["Análise e aprovação de crédito", /\banalise\s+(?:(?:e|a)\s+)?aprovacao\s+de\s+credito\b/],
  ["Limite de crédito", /\blimites?\s+(?:de\s+)?creditos?\b|\bsaldo\s+(?:do\s+)?limite\b.*\bcreditos?\b/],
  ["Programação financeira", /\bprogramacao\s+financeir[ao]\b|\bprogram(?:ar|acao)\s+(?:o\s+|dos?\s+|de\s+)?pagamentos?\b/],
  ["Configurador de aprovação", /\bconfigurador\s+de\s+aprovacao\b/],
  ["Central de aprovação", /\bcentral\s+(?:de\s+)?aprovacao\b/],
  ["Restrição de venda", /\brestricao\s+de\s+vendas?\b/],
  ["Lançamento de despesa", /\blancamento\s+de\s+despesas?\b/],
  ["Configurador de encargo financeiro", /\bconfigur(?:acao|ador)\s+(?:de\s+)?encargos?\s+financeiros?\b/],
  ["Cartão de crédito", /\b(?:cartao|cartoes)\s+de\s+credito\b/],
];

export function inferFinancialRoutine(value: string | null | undefined) {
  const title = normalizeDomainText(value).replace(/[^a-z0-9]+/g, " ").trim();
  const combined = /\bcontas?\s+a\s+(?:pagar\s+e\s+(?:a\s+)?receber|receber\s+e\s+(?:a\s+)?pagar)\b/.test(title);
  const payable = combined || /\bcontas?\s+a\s+pagar\b|^contas\s+e\s+pagar\b/.test(title);
  const receivable = combined || /\bcontas?\s+a\s+receber\b/.test(title);
  if (/\bborderos?\b/.test(title)) {
    const payment = payable || /\bborderos?\s+(?:de\s+)?pagamentos?\b/.test(title);
    const collection = receivable || /\bborderos?\s+(?:de\s+)?(?:recebimento|cobranca)\b/.test(title);
    if (payment && !collection) return "Borderô de pagamento";
    if (collection && !payment) return "Borderô de recebimento";
    return "Borderô";
  }
  const specific = financeRoutines.find(([, expression]) => expression.test(title));
  if (specific) return specific[0];
  if (payable && receivable) return "Contas a pagar e receber";
  if (payable) return "Contas a pagar";
  if (receivable) return "Contas a receber";
  if (/\bboletos?\b/.test(title)) return "Boletos";
  if (/\bconciliacao\s+(?:bancaria|financeira)\b/.test(title)) return "Conciliação financeira";
  if (/\bextratos?\s+(?:(?:de|da)\s+)?contas?\s+financeiras?\b/.test(title)) return "Extrato da conta financeira";
  if (/\bextratos?\s+(?:bancarios?|(?:de|do)\s+banco)\b/.test(title)) return "Extrato bancário";
  if (/\bcheques?\s+recebidos?\b/.test(title)) return "Gestão de cheques recebidos";
  if (/\bcheques?\b/.test(title)) return "Cheques";
  if (/\brecebimento\s+(?:de\s+)?adiantamentos?\b/.test(title)) return "Recebimento de adiantamento";
  if (/\badiantamentos?\b/.test(title)) return "Adiantamentos";
  if (/\b(?:retorno|remessa)\s+bancari[oa]s?\b|\barquivo\s+(?:(?:de|do)\s+)?(?:remessa|retorno)\b|\bcnab\b/.test(title)) return "Remessa e retorno bancário";
  if (/\btitulos?\b/.test(title) && !/\bsem\s+titulo\b|\btitulos?\s+(?:de|do|da)\s+(?:relatorio|coluna|abas?|paginas?|tela|grafico|assunto)\b/.test(title)) return "Títulos financeiros";
  return null;
}

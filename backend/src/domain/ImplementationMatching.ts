import { portfolioNames, SIMER_CLIENTS } from "./OperationalScope";

const words = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Considere também nomes fora da carteira visível. Um conflito nunca vira
// um vínculo automático só porque o consultor não tem acesso ao outro cliente.
export function matchCustomer(subject: string, description: string | null, clients = SIMER_CLIENTS) {
  const fields = [subject, (description || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi," ")]
    .map(text => " " + words(text) + " ");
  const hits = clients.filter(client => portfolioNames(client).some(alias => {
    const name = words(alias);
    return name.length >= 3 && fields.some(text => text.includes(" " + name + " "));
  }));
  return { client: hits.length === 1 ? hits[0]! : null, ambiguous: hits.length > 1 };
}

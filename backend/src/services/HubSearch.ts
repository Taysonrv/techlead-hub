import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { problemTerms } from "./KnownProblemSearch";

// Apenas candidatos adicionais. A consulta Prisma mantém a busca literal completa e
// aplica a carteira, o perfil e o tipo. Limitar os IDs evita exceder os parâmetros
// do PostgreSQL quando o usuário ainda está digitando um termo muito comum.
export async function searchCandidates(query: string, tickets: boolean, tasks: boolean) {
  const terms = problemTerms(query);
  const patterns = terms.map(t => "%" + t + "%");
  const matches = (fields: Prisma.Sql) => Prisma.sql`
    translate(lower(concat_ws(' ',${fields})), 'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc')
    LIKE ALL(${patterns}::text[])`;
  const text = terms.length && !/^\d+$/.test(query);
  const [ticketRows, taskRows] = await Promise.all([
    text && tickets ? prisma.$queryRaw<{ id: number }[]>`
      SELECT id FROM "Ticket" WHERE "ticketType"=2 AND NOT "isDeleted"
      AND ${matches(Prisma.sql`subject,client,category,service`)} ORDER BY id DESC LIMIT 8000` : [],
    text && tasks ? prisma.$queryRaw<{ id: number }[]>`
      SELECT id FROM "AzureWorkItem" WHERE ${matches(Prisma.sql`title,client,module,process`)} ORDER BY id DESC LIMIT 8000` : [],
  ]);
  return { tickets: ticketRows.map(r => r.id), tasks: taskRows.map(r => r.id) };
}

type Hit = { id: string; type: string; title: string; subtitle: string; path: string };
export function balanceResults<T extends Hit>(items: T[], query: string) {
  const groups = new Map<string, T[]>();
  const exact: T[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (item.id === "ticket-" + query || item.id === "task-" + query) {
      exact.push(item);
      continue;
    }
    const key = item.id.startsWith("ticket-") ? "Ticket" : item.type;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  const result = [...exact];
  const rows = Math.max(0, ...Array.from(groups.values(), group => group.length));
  for (let index = 0; index < rows; index++) {
    for (const group of groups.values()) {
      const item = group[index];
      if (item) result.push(item);
    }
  }
  return result;
}

import assert from "node:assert/strict";
import test from "node:test";
import { balanceResults, searchCandidates } from "../src/services/HubSearch";
import { prisma } from "../src/database/prisma";

const hit = (id: string, type: string) => ({ id, type, title: "Análise e aprovação de crédito", subtitle: "", path: "/" });
const records = [
  hit("ticket-815242", "Ticket"), hit("ticket-815243", "Ticket"),
  hit("task-27191", "Evolução"), hit("task-27192", "Evolução"),
  hit("problem-1411", "Problema conhecido"), hit("problem-1412", "Problema conhecido"),
];

test("intercala atendimentos, evoluções e problemas sem repetir os vínculos da implantação", () => {
  const results = balanceResults([...records, hit("ticket-815242", "Implantação")], "analise");
  assert.deepEqual(results.map(r => r.id), [
    "ticket-815242", "task-27191", "problem-1411", "ticket-815243", "task-27192", "problem-1412",
  ]);
  assert.equal(balanceResults(records, "27192")[0]?.id, "task-27192");
  assert.equal(balanceResults(records, "815243")[0]?.id, "ticket-815243");
});

test("busca por assunto usa termos parametrizados sem acentos e sem exigir preposições", async t => {
  const original = prisma.$queryRaw;
  const queries: unknown[][] = [];
  Reflect.set(prisma, "$queryRaw", async (sql: TemplateStringsArray, filter: { values: unknown[] }) => {
    queries.push(filter.values);
    return [{ id: sql[0]?.includes('"Ticket"') ? 42 : 27191 }];
  });
  t.after(() => { Reflect.set(prisma, "$queryRaw", original); });
  const input = "Análise e Aprovação de Crédito";
  const matches = await searchCandidates(input, true, true);
  assert.deepEqual(matches, { tickets: [42], tasks: [27191] });
  assert.deepEqual(await searchCandidates("analise aprovacao credito", true, true), matches);
  assert.equal(queries.length, 4);
  for (const params of queries) assert.deepEqual(params, [["%analise%", "%aprovacao%", "%credito%"]]);
  assert.deepEqual(await searchCandidates(input, false, false), { tickets: [], tasks: [] });
  await searchCandidates("815242", true, true);
  assert.equal(queries.length, 4);
});

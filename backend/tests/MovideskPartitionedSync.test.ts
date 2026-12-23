import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { MovideskService } from "../src/services/MovideskService";
import { SIMER_CLIENT_SCOPE_NAMES, SUPPORT_ANALYSTS } from "../src/domain/OperationalScope";

const stamp = "2026-12-08T10:00:00.1234567Z";
const since = new Date("2026-12-07T12:00:00Z");
const clients = SIMER_CLIENT_SCOPE_NAMES;
const tickets = Array.from({ length: 110 }, (_, i) => ({
  id: i + 1, lastUpdate: stamp, names: i % 3 === 0 ? [clients[0], clients[5]] : [clients[0]],
  owner: SUPPORT_ANALYSTS[0] as string, subject: "",
}));
tickets.push(
  { id: 111, lastUpdate: stamp, names: ["SIAGRI SISTEMAS"], owner: SUPPORT_ANALYSTS[0], subject: "CooperMutum" },
  { id: 112, lastUpdate: stamp, names: ["SIAGRI SISTEMAS"], owner: "Outro", subject: "Outro projeto" },
  { id: 113, lastUpdate: stamp, names: ["SIAGRI SISTEMAS"], owner: "Outro", subject: "Carga - CooperMutum" },
  { id: 114, lastUpdate: stamp, names: ["SIAGRI SISTEMAS"], owner: "Outro", subject: "(COOPERMUTUM)" },
);

function setup(t: TestContext) {
  const service = new MovideskService();
  const calls: { url: string; filter: string }[] = [];
  t.mock.method(service as any, "token", () => "fixture");
  t.mock.method(service as any, "getWithRetry", async (url: string, config: any) => {
    const { $filter: filter, $orderby, $top } = config.params;
    calls.push({ url, filter });
    const queryNames = [...filter.matchAll(/c\/organization\/businessName eq '([^']+)'/g)].map(m => m[1]);
    const owners = [...filter.matchAll(/owner\/businessName eq '([^']+)'/g)].map(m => m[1]);
    const subjects = [...filter.matchAll(/contains\(subject,'([^']+)'\)/g)].map(m => m[1]);
    assert.ok(queryNames.length >= 1 && queryNames.length <= 5);
    assert.ok(owners.length <= 5);
    const cursor = /lastUpdate eq ([^ ]+) and id (gt|lt) (\d+)/.exec(filter);
    if (cursor) assert.equal(cursor[1], stamp);
    const direction = $orderby.startsWith("lastUpdate asc") ? 1 : -1;
    const matches = tickets.filter(ticket => ticket.names.some(name => queryNames.includes(name)) &&
      (!subjects.length || subjects.some(word => ticket.subject.includes(word))) &&
      (!owners.length || owners.includes(ticket.owner)) &&
      (!cursor || direction * (ticket.id - Number(cursor[3])) > 0));
    return { data: matches.sort((a,b) => direction * (a.id - b.id)).slice(0, $top) };
  });
  return { service, calls };
}

test("incremental divide o filtro, preserva aliases, desempata por ID e reúne tickets de múltiplos grupos uma vez", async t => {
  const { service, calls } = setup(t);
  const result = [];
  for await (const rows of (service as any).scopedPages({ since })) result.push(...rows.map((row: any) => row.id));
  assert.deepEqual(result, tickets.filter(t => t.id !== 112).map(t => t.id));
  assert.ok(calls.every(c => !c.filter.includes("createdDate")));
  assert.ok(calls.some(c => c.filter.includes(since.toISOString())));
  assert.ok(calls.some(c => c.filter.includes("id gt 50")));
  for (const name of [...clients, ...SUPPORT_ANALYSTS]) assert.ok(calls.some(c => c.filter.includes(`'${name}'`)));
});

test("baseline, histórico, prévias e checkpoint legado usam as consultas particionadas", async t => {
  const { service, calls } = setup(t);
  const cursor = await (service as any).reconstructFullCursor(53);
  assert.deepEqual(cursor, { id: 53, lastUpdate: stamp });
  const resumed = await (service as any).sampleScope({ cursor });
  assert.equal(resumed[0].id,54);
  const latest = await (service as any).sampleScope({ descending: true, size: 3 });
  assert.deepEqual(latest.map((r:any) => r.id), [114,113,111]);
  const historical = [];
  for await (const rows of (service as any).scopedPages({ past: true })) historical.push(...rows);
  assert.equal(historical.length,113);
  assert.ok(calls.some(c => c.url.endsWith("/tickets/past") && c.filter.includes("id gt 50")));
  assert.ok(calls.every(c => c.filter.includes("createdDate ge")));
});

test("falha em qualquer grupo interrompe a página em vez de retornar um resultado parcial", async t => {
  const service = new MovideskService();
  t.mock.method(service as any, "token", () => "fixture");
  let calls = 0;
  t.mock.method(service as any, "getWithRetry", async () => {
    if (++calls === 2) throw new Error("consulta indisponível");
    return { data: [tickets[0]] };
  });
  await assert.rejects((service as any).scopedPages({ since }).next(), /consulta indisponível/);
});

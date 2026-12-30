import test from "node:test";
import assert from "node:assert/strict";
import { initialPortfolio } from "../src/domain/Implementation";
import { prisma } from "../src/database/prisma";
import { collectImplementationEvents, eventsFor } from "../src/services/ImplementationTeams";
import { implementationTeamsSettings, parseRoutes, saveImplementationTeams } from "../src/services/ImplementationTeamsSettings";
import { buildImplementationTaskCard } from "../src/services/TeamsWorkflowAdaptiveCards";

const clients = initialPortfolio().projects.map(p => p.client);
const project = initialPortfolio().projects.find(p => p.client.startsWith("CAMP "))!;
const url = (id: number) => `https://example.environment.api.powerplatform.com/powerautomate/automations/direct/workflows/${id}/triggers/manual/paths/invoke?sig=example`;
const empty = { enabled: false, client: "", webhook: "" };
const camp = { enabled: true, client: project.client, webhook: url(1) };
const initial = [camp, empty, empty];
const start = new Date("2026-12-29T10:00Z");
const earlier = new Date("2026-12-28T10:00Z");
const today = new Date("2026-12-29T10:05Z");
const routes = parseRoutes(initial, [], clients, start);
const route = routes[0]!;
const task = {
  id: 27182, title: "Ficha do Produtor", workItemType: "Evolução", state: "Desenvolvimento", client: "CAMP",
  azureCreatedAt: today, azureClosedAt: null, stateChangedAt: null, areaPath: "Simer", deliveredVersion: null, movideskTicket: null,
};

test("cada grupo exige um cliente e fluxo distintos e uma URL assinada do Teams", () => {
  const other = { ...camp, client: clients[1]! };
  assert.throws(() => parseRoutes([camp, { ...camp, webhook: url(2) }, empty], [], clients), /clientes diferentes/);
  assert.throws(() => parseRoutes([camp, { ...other, webhook: url(1) + "2" }, empty], [], clients), /fluxo próprio/);
  for (const webhook of [url(1).split("?")[0], url(1).replace("https:", "http:"), url(1).replace(".com/", ".com.invalid/")])
    assert.throws(() => parseRoutes([{ ...camp, webhook }, empty, empty], [], clients), /HTTPS/);
  assert.throws(() => parseRoutes([{ ...other, webhook: "" }, empty, empty], routes, clients), /webhook/);
  assert.throws(() => parseRoutes([camp], [], clients), /três/);
});

test("preserva o segredo e a data ao editar outro grupo e invalida a rota ao trocar ou pausar", () => {
  const same = { ...camp, webhook: "" };
  const saved = parseRoutes([same, { ...camp, client: clients[1]!, webhook: url(2) }, empty], routes, clients, today);
  assert.deepEqual(saved[0], route);
  for (const r of [empty, { ...same, enabled: false }, { ...camp, webhook: url(3) }]) {
    const next = parseRoutes([r, empty, empty], routes, clients, today)[0]!;
    assert.notEqual(next.routeId, route.routeId);
    assert.equal(next.since, today.toISOString());
    if (!next.client) assert.equal(next.webhook, "");
  }
});

test("consultores não leem nem alteram fluxos", async () => {
  const user = { role: "ANALISTA", userId: 4, permissions: ["implementation-consultant"] };
  await assert.rejects(implementationTeamsSettings(user), { statusCode: 403 });
  await assert.rejects(saveImplementationTeams(user, {}), { statusCode: 403 });
});

test("abertura exige cliente principal da implantação e ignora histórico, homônimos e cancelamentos", () => {
  assert.deepEqual(eventsFor(task, route, project), ["IMPL_TASK_CREATED"]);
  for (const changes of [{ client: "COAGRO", title: "CAMP" }, { client: "CAMP XYZ" }, { state: "Cancelada" },
    { azureCreatedAt: earlier }, { workItemType: "Epic" }, { areaPath: "Agrosys" }])
    assert.deepEqual(eventsFor({ ...task, ...changes }, route, project), []);
  assert.deepEqual(eventsFor(task, route, { ...project, live: "2026-12-28" }), []);
  assert.deepEqual(eventsFor(task, { ...route, enabled: false }, project), []);
});

test("conclusão de tarefa antiga aguarda a versão entregue, inclusive quando preenchida depois", () => {
  const done = { ...task, azureCreatedAt: earlier, state: "Concluída", stateChangedAt: today, registeredVersion: "7.18" };
  for (const deliveredVersion of [null, " ", "-", "Não informada"])
    assert.deepEqual(eventsFor({ ...done, deliveredVersion }, route, project), []);
  const delivered = { ...done, deliveredVersion: "7.19.26-lte" };
  assert.deepEqual(eventsFor(delivered, route, project), ["IMPL_TASK_COMPLETED"]);
  assert.deepEqual(eventsFor({ ...delivered, azureClosedAt: earlier }, route, project), []);
  assert.deepEqual(eventsFor({ ...delivered, azureCreatedAt: today }, route, project), ["IMPL_TASK_CREATED", "IMPL_TASK_COMPLETED"]);
});

test("card de entrega mostra versão e links, sem confundir previsão com versão ou inventar ticket", () => {
  const view = { id: task.id, title: task.title, client: project.client, creator: "Consultor",
    ticket: null, version: null, scope: "4º trimestre de 2026", azureUrl: "https://dev.azure.com/org/p/_workitems/edit/27182" };
  const opening = JSON.stringify(buildImplementationTaskCard(view, ""));
  assert.match(opening, /4º trimestre/);
  assert.doesNotMatch(opening, /atendimento|Versão entregue/);
  const completion = JSON.stringify(buildImplementationTaskCard({ ...view, version: "7.19.26", ticket: 860800 }, "https://example.invalid"));
  assert.match(completion, /Versão entregue.*7.19.26/);
  assert.match(completion, /Ticket\/Edit\/860800/);
  assert.doesNotMatch(completion, /4º trimestre/);
});

test("a mesma sincronização pode registrar os dois eventos e a fila não persiste o webhook", async t => {
  function stub(target: object, method: string, value: unknown) {
    const delegate = target as Record<string, unknown>;
    const original = delegate[method];
    delegate[method] = value;
    t.after(() => { delegate[method] = original; });
  }
  stub(prisma.systemSetting, "findUnique", async () => null);
  type Row = { eventKey: string; eventType: string; payload: unknown };
  const rows = new Map<string, Row>();
  stub(prisma.azureWorkItem, "findMany", async () => [
    { ...task, state: "Concluído", azureClosedAt: today, deliveredVersion: "7.19" },
    { ...task, id: 27183, client: "COAGRO" },
  ]);
  stub(prisma.teamsWorkflowOutbox, "createMany", async ({ data, skipDuplicates }: { data: Row[]; skipDuplicates: boolean }) => {
    assert.equal(skipDuplicates, true);
    for (const row of data) rows.set(row.eventKey, row);
  });
  await collectImplementationEvents(prisma, routes, 0);
  await collectImplementationEvents(prisma, routes, 0);
  assert.deepEqual([...rows.keys()], ["IMPL_TASK_CREATED:27182", "IMPL_TASK_COMPLETED:27182"]);
  for (const row of rows.values()) assert.deepEqual(row.payload, { routeId: route.routeId });
});

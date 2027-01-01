import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

process.env.TZ = "UTC";
const url = js => "data:text/javascript," + encodeURIComponent(js);
function loadModule(name, imports = {}) {
  let source = ts.transpileModule(readFileSync(new URL("../src/utils/" + name + ".ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [name, module] of Object.entries(imports)) source = source.replace(JSON.stringify("./" + name), JSON.stringify(module));
  return url(source);
}
const coordinationPeriod = loadModule("coordinationPeriod");
const clientPeriods = loadModule("clientPeriods", { coordinationPeriod });
const { clientDateBounds } = await import(clientPeriods);
const { cardPeriod, backlogSummary, inBacklog, groupAgents, agentCounts } = await import(loadModule("teamDashboard", {
  coordinationPeriod, clientPeriods, operationalMetrics: loadModule("operationalMetrics"),
}));

const today = "2026-12-23";
const dates = { startDate: "2026-12-01", endDate: today };
const global = clientDateBounds(dates);
const ticket = (id, fields) => ({
  movideskId: id, ticketType: 2, createdDate: "2026-12-01T14:00:00Z", baseStatus: "New", ...fields,
});

test("Dia e personalizado com datas iguais incluem exatamente o dia de Brasília", () => {
  const day = cardPeriod("day", global, dates, today);
  assert.equal(day.start.toISOString(), "2026-12-23T03:00:00.000Z");
  assert.equal(day.end.toISOString(), "2026-12-24T02:59:59.999Z");
  assert.deepEqual(day, cardPeriod("custom", global, { ...dates, startDate: today }, today));
  assert.equal(cardPeriod("global", global, dates, today), global);
  assert.equal(cardPeriod("day", global, { ...dates, endDate: "2026-12-24" }, today), null);
  assert.equal(cardPeriod("custom", global, { ...dates, startDate: "2026-12-24" }, today), null);
  assert.equal(cardPeriod("day", global, { ...dates, endDate: "" }, today), null);
});

const tickets = [
  ticket(1), ticket(2, { ticketType: 1 }), ticket(3, { ticketType: null }),
  ticket(4, { baseStatus: "Closed", resolvedDate: "2026-12-22T03:00:00Z" }),
  ticket(5, { baseStatus: "Closed", closedDate: "2026-12-23T02:59:59.999Z" }),
  ticket(6, { reopenedDate: "2026-12-23T03:00:00Z" }),
  ticket(7, { createdDate: "2026-12-23T03:00:00Z" }),
  ticket(8, { createdDate: "invalid" }),
];

test("Um dia passado compara com a véspera, sem substituir o histórico pelo saldo atual", () => {
  const period = cardPeriod("day", global, { ...dates, endDate: "2026-12-22" }, today);
  const { series, last, previous, delta, mean, peak } = backlogSummary(tickets, period, today);
  assert.equal(series.length, 1);
  assert.equal(last.total, 1);
  assert.equal(previous.total, 3);
  assert.equal(delta, -2);
  assert.equal(mean, 1);
  assert.equal(peak.total, 1);
});

test("Pontos, pico e detalhamento usam o mesmo recorte de tickets públicos", () => {
  const period = cardPeriod("custom", global, { ...dates, startDate: "2026-12-21" }, today);
  const data = backlogSummary(tickets, period, today);
  assert.deepEqual(data.series.map(point => point.total), [3, 1, 4]);
  assert.equal(data.peak.key, today);
  assert.equal(data.mean, 8 / 3);
  for (const point of data.series) {
    const list = tickets.filter(row => inBacklog(row, point.date, data.today));
    assert.equal(list.length, point.total);
  }
});

test("Resoluções, fechamentos e avaliações respeitam os limites do dia e o agente atual", () => {
  const day = cardPeriod("day", global, dates, today);
  const rows = [
    ticket(9, { owner: " Ana ", resolvedDate: day.start.toISOString(), baseStatus: "Closed" }),
    ticket(10, { owner: "Ana", resolvedDate: day.end.toISOString() }),
    ticket(11, { owner: "Luiz", resolvedDate: "2026-12-23T02:59:59.999Z", surveyResponses: [
      { value: 4, responseDate: day.end.toISOString() }, { value: 5, responseDate: day.start.toISOString() },
    ] }),
    ticket(12, { owner: "Bia", resolvedDate: "2026-12-24T03:00:00.000Z" }),
  ];
  assert.deepEqual(groupAgents(rows, day), [
    { owner: "Ana", resolved: 2, closed: 1, evaluated: 0 },
    { owner: "Luiz", resolved: 0, closed: 0, evaluated: 2 },
  ]);
  assert.equal(rows.filter(row => agentCounts(row, day).evaluated > 0).length, 1);
});

test("Intervalo extenso não exibe saldo de uma série truncada como se fosse o último dia", () => {
  const period = clientDateBounds({ startDate: "2010-01-01", endDate: today });
  assert.equal(backlogSummary(tickets, period, today), null);
});

test("histórico do Suporte respeita os ciclos, a consulta por clique e a ausência de histórico", () => {
  const rows = [
    ticket(1, { resolvedDate: "2026-12-04T12:00:00Z", supportMetrics: { resolved: false },
      supportSpans: [{ de: "2026-12-02", ate: "2026-12-04" }, { de: "2026-12-07", ate: "" }] }),
    ticket(2, { supportSpans: [] }),
  ];
  const result = backlogSummary(rows, global, today);
  assert.equal(groupAgents(rows, global).length, 0);
  assert.deepEqual(result.series.slice(0, 8).map(p => p.total), [0, 1, 1, 0, 0, 0, 1, 1]);
  for (const point of result.series) {
    assert.equal(point.total, rows.filter(row => inBacklog(row, point.date, result.today)).length);
  }
  assert.equal(result.last.total, 2);
});

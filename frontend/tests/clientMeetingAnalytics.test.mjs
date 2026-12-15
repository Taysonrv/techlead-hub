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
const { clientDateBounds, previousClientRange } = await import(clientPeriods);
const { buildClientMeetingAnalytics, clientAnalyticsByRange, clientMovementTimeline } = await import(loadModule("clientMeetingAnalytics", {
  coordinationPeriod, clientPeriods,
  operationalMetrics: loadModule("operationalMetrics"),
  timestampSla: loadModule("timestampSla"),
}));

const row = (id, createdDate, more = {}) => ({
  id, movideskId: id, subject: "Atendimento " + id, client: "Cliente teste", owner: "Suporte",
  category: "Problema", urgency: "Média", status: "Em atendimento", baseStatus: "InAttendance",
  ticketType: 2, isWithSimer: true, createdDate, firstResponseDueDate: null, firstResponseDate: null,
  resolvedDate: null, closedDate: null,
  ...more,
});
const nov = "2026-11-07T12:00:00-03:00";
const oct = "2026-10-07T12:00:00-03:00";
const period = (startDate, endDate) => ({ startDate, endDate });
const november = period("2026-11-01", "2026-11-12");
const october = period("2026-10-01", "2026-10-12");
const snapshot = new Date("2026-12-03T12:00:00-03:00");
const withinNovember = (rows) => buildClientMeetingAnalytics(rows, november, snapshot);
const ids = rows => rows.map(ticket => ticket.id);
const dataRows = [
  row(1, nov, { category: "Bug", firstResponseDueDate: "2026-11-07T14:00:00-03:00", firstResponseDate: "2026-11-07T13:00:00-03:00" }),
  row(2, nov, { baseStatus: "Resolved", resolvedDate: "2026-11-09T13:00:00-03:00" }),
  row(3, oct, { client: "Outro cliente SIMER", category: "Bug", baseStatus: "Stopped" }),
  row(4, "2026-09-15T12:00:00-03:00", { baseStatus: "New" }),
  row(5, nov, { ticketType: 1, baseStatus: "New" }),
  row(6, oct, { baseStatus: "Closed", resolvedDate: "2026-11-08T11:00:00-03:00" }),
  row(7, oct, { baseStatus: "Resolved", resolvedDate: "2026-10-10T10:00:00-03:00" }),
  row(8, "2026-11-15T11:00:00-03:00", { baseStatus: "New" }),
  row(9, nov, { isWithSimer: false }),
];

test("período geral e recortes próprios calculam coortes independentes e retêm todo o intervalo", () => {
  const forRange = clientAnalyticsByRange(dataRows);
  const general = forRange(period("2026-10-07", "2026-11-07"));
  const custom = forRange(october);
  assert.deepEqual(ids(general.opened.currentTickets), [1, 2, 3, 5, 6, 7]);
  assert.deepEqual(ids(custom.opened.currentTickets), [3, 6, 7]);
  assert.deepEqual(ids(general.resolved.currentTickets), [7]);
  assert.equal(forRange(general.range), general);
  assert.deepEqual(ids(forRange(november).opened.currentTickets), [1, 2, 5]);
});

test("mês parcial compara os mesmos dias anteriores e permite resoluções de tickets antigos", () => {
  const result = withinNovember(dataRows);
  assert.deepEqual(result.previousRange, october);
  assert.deepEqual(ids(result.opened.currentTickets), [1, 2, 5]);
  assert.deepEqual(ids(result.opened.previousTickets), [3, 6, 7]);
  assert.deepEqual(ids(result.resolved.currentTickets), [2, 6]);
  assert.deepEqual(ids(result.resolved.previousTickets), [7]);
  assert.equal(result.bug.current, 1);
  assert.equal(result.bug.previous, 1);
});

test("comparações de mês cheio e de intervalos personalizados usam datas explícitas", () => {
  assert.deepEqual(previousClientRange(period("2026-03-01", "2026-03-31")), period("2026-02-01", "2026-02-28"));
  assert.deepEqual(previousClientRange(period("2026-11-30", "2026-12-02")), period("2026-11-27", "2026-11-29"));
});

test("pendências públicas, status, responsável e antiguidade usam as aberturas do recorte", () => {
  const result = withinNovember(dataRows);
  assert.deepEqual(ids(result.pending), [1]);
  assert.deepEqual(result.pendingByOwner.map(item => [item.name, item.value, ids(item.tickets)]), [["Suporte", 1, [1]]]);
  assert.deepEqual(result.pendingByStatus.map(item => item.name), ["Em atendimento"]);
  assert.deepEqual(result.pendingByAge.map(item => item.name), ["8 a 30 dias"]);
  const historic = buildClientMeetingAnalytics(dataRows, october, snapshot);
  assert.deepEqual(ids(historic.pending), [3]);
  assert.equal(historic.pendingByAge[0].name, "31 a 90 dias");
});

test("SLA usa somente registros mensuráveis e os mesmos tickets do detalhe", () => {
  const result = withinNovember(dataRows);
  assert.equal(result.responseSla.within, 1);
  assert.equal(result.responseSla.percentage, 100);
  assert.deepEqual(ids(result.responseSla.measuredTickets), [1]);
  assert.equal(result.solutionSla.percentage, null);
});

test("reabertura mantém evento de resolução e cancelamento fica fora dos encerramentos", () => {
  const reopened = row(21, oct, { resolvedDate: "2026-11-02T11:00:00-03:00", reopenedDate: "2026-11-03T11:00:00-03:00" });
  const closed = row(22, nov, { baseStatus: "Closed", resolvedDate: nov, closedDate: "2026-11-09T12:00:00-03:00" });
  const cancelled = row(23, nov, { baseStatus: "Canceled", closedDate: "2026-11-09T12:00:00-03:00", canceledDate: "2026-11-09T12:00:00-03:00" });
  const result = withinNovember([reopened, closed, cancelled]);
  assert.deepEqual(ids(result.resolved.currentTickets), [21, 22]);
  assert.deepEqual(ids(result.reopened), [21]);
  assert.deepEqual(ids(result.closed), [22]);
  assert.deepEqual(ids(result.pending), []);
});

test("primeiro contato é medido pela resolução e satisfação pela resposta da pesquisa", () => {
  const yes = row(31, oct, { resolvedDate: nov, resolvedInFirstCall: true, satisfactionDate: nov, satisfactionScore: 5 });
  const no = row(32, nov, { resolvedDate: nov, resolvedInFirstCall: false, satisfactionDate: nov, satisfactionScore: 2 });
  const missing = row(33, nov, { resolvedDate: nov, satisfactionScore: 5 });
  const otherPeriod = row(34, nov, { satisfactionDate: oct, satisfactionScore: 4 });
  const result = withinNovember([yes, no, missing, otherPeriod]);
  assert.deepEqual(ids(result.firstCall.tickets), [31, 32]);
  assert.equal(result.firstCall.eligible, 3);
  assert.equal(result.firstCall.percentage, 50);
  assert.deepEqual(ids(result.csat.tickets), [31, 32]);
  assert.equal(result.csat.percentage, 50);
});

test("gráfico e drilldown respeitam o início, o fim e a virada de dia em Brasília", () => {
  const range = period("2026-11-30", "2026-12-02");
  const rows = [
    row(101, "2026-11-30T02:59:59Z"),
    row(102, "2026-11-30T03:00:00Z", { category: "Bug" }),
    row(103, "2026-12-02T23:59:59.999-03:00"),
    row(104, "2026-12-03T03:00:00Z"),
    row(105, oct, { resolvedDate: "2026-12-01T03:01:00Z" }),
  ];
  const { start, end } = clientDateBounds(range);
  assert.equal(start.toISOString(), "2026-11-30T03:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-03T02:59:59.999Z");
  const result = buildClientMeetingAnalytics(rows, range, snapshot);
  const buckets = clientMovementTimeline(result);
  assert.deepEqual(buckets.map(bucket => bucket.key), ["2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepEqual(ids(buckets.flatMap(bucket => bucket.opened)), ids(result.opened.currentTickets));
  assert.deepEqual(ids(buckets.flatMap(bucket => bucket.resolved)), [105]);
  assert.deepEqual(ids(buckets[0].bugs), [102]);
  assert.deepEqual(ids(buckets[2].pending), [103]);
});

import { supportMetrics } from "../src/domain/SupportMetrics";
import { buildOperationalCohorts, summarizeSurveys } from "../../frontend/src/utils/operationalMetrics";
import { calculateTimestampSla } from "../../frontend/src/utils/timestampSla";
import { buildMonthlySla } from "../../frontend/src/utils/monthlySla";

import { test } from "node:test";
import assert from "node:assert/strict";
import { day, holidays, scope, parameters, prepare, type Entry } from "../src/domain/SupportIndicators";
const date = (s: string) => new Date(s + "-03:00");
const t = {
  movideskId: 1,
  subject: "Teste",
  client: "COMAG",
  isDeleted: false,
  ticketType: 2,
  category: "Problema",
  urgency: null,
  serviceFirstLevel: "Simer",
  serviceSecondLevel: "Fiscal",
  serviceThirdLevel: "NF-e",
  owner: "Agente",
  ownerTeam: "SUPORTE SIMER | N1",
  status: "Fechado",
  justification: null,
  baseStatus: "Closed",
  createdDate: date("2026-10-23T08:00"),
  closedDate: date("2026-10-26T10:00"),
  resolvedDate: date("2026-10-26T10:00"),
  slaSolutionDueDate: date("2026-10-26T10:00"),
  slaRealResponseDate: date("2026-10-23T09:00"),
  slaResponseDueDate: date("2026-10-23T09:00"),
  slaResponseTimeMinutes: 60,
  slaSolutionTimeMinutes: 180,
};
const event = (s: string, status: string, justification = "", profileType = 1): Entry => ({
  changedDate: date(s),
  status,
  justification,
  changedById: null,
  changedByName: null,
  rawData: profileType ? { changedBy: { profileType } } : null,
});
const calculate = (e: Entry[], ticket = t) =>
  prepare(ticket, e, date("2026-10-31T11:00"), holidays(2026), "COMAG");
test("carteira, corte COMAG à meia-noite de Brasília e exceção da coordenação", () => {
  const cfg = parameters();
  assert.equal(day(new Date("2026-10-23T02:59:59Z")), "2026-10-22");
  assert.equal(scope(t, cfg), "COMAG");
  for (const patch of [
    { client: "COAP TESTE" },
    { ticketType: 1 },
    { isDeleted: true },
    { createdDate: date("2026-10-22T23:59") },
    { ownerTeam: "SUPORTE SIMER - Implantação" },
    { ownerTeam: "SUPORTE SIMER | INSUMOS" },
    { ownerTeam: "SIMER | N1" },
  ])
    assert.equal(scope({ ...t, ...patch }, cfg), null);
  const boss = { ...t, owner: "Wellington Alves Gold", ownerTeam: "SUPORTE SIMER | Coordenação" };
  assert.equal(scope(boss, cfg), null);
  assert.equal(scope({ ...boss, movideskId: 839948 }, cfg), "COMAG");
});
test("histórico determina posse, pausas, reabertura e autor final, sem substituir prazo oficial", () => {
  const events = [
    event("2026-10-23T08:00", "Novo"),
    event("2026-10-23T10:00", "Aguardando", "Retorno do cliente"),
    event("2026-10-26T08:00", "Resolvido"),
    event("2026-10-26T08:30", "Aguardando", "Desenvolvimento", 2),
    event("2026-10-26T10:00", "Fechado", "", 0),
  ];
  const { row, spans } = calculate(events);
  assert.deepEqual(spans, [{ ticket: "1", de: "2026-10-23", ate: "2026-10-26", controle: "Cliente" }]);
  assert.equal(row.reaberturas, "2026-10-26:cliente");
  assert.equal(row.fechado_por, "sistema");
  assert.equal(row.sla_solucao, "no prazo");
  assert.equal(row.sla_resposta, "no prazo");
  assert.equal(row.usado_h, 3.5);
  assert.equal(row.venceu_com, "");
  const late = calculate(events, { ...t, slaSolutionDueDate: date("2026-10-26T09:30") });
  assert.equal(late.row.venceu_com, "Núcleo Simer");
  assert.equal(late.row.sla_solucao, "vencido");
  assert.equal(
    calculate(events.map((e, i) => (i === 3 ? { ...e, changedById: "id", rawData: null } : e))).row.reaberturas,
    "2026-10-26:desconhecido",
  );
  assert.equal(row.modulo, "Fiscal");
  assert.equal(calculate(events, { ...t, category: "Adequação" }).row.sla_solucao, "");
  assert.equal(calculate(events, { ...t, baseStatus: "Canceled" }).row.sla_resposta, "");
});
test("sábado depende da categoria, pausado sozinho conta, falta de histórico não inventa backlog", () => {
  const events = [event("2026-10-23T08:00", "Pausado"), event("2026-10-26T10:00", "Fechado", "", 2)];
  assert.equal(calculate(events).row.usado_h, 16.5);
  assert.equal(calculate(events, { ...t, category: "Bug" }).row.usado_h, 12);
  assert.equal(calculate(events).row.fechado_por, "cliente");
  assert.equal(calculate([]).incomplete, true);
  assert.equal(calculate([]).spans.length, 0);
  assert.ok(holidays(2026).has("2026-04-03"));
});

test("dashboard e série mensal medem as mesmas entradas e resoluções dos indicadores", () => {
  const rows = [
    { ...t, createdDate: date("2026-09-30T23:59") },
    { ...t, baseStatus: "InAttendance" },
    { ...t, baseStatus: "Canceled" },
    { ...t, category: "Pesquisa de satisfação" },
    { ...t, slaSolutionDueDate: null, slaRealResponseDate: null },
    { ...t, slaSolutionDueDate: date("2026-10-26T09:59"), slaRealResponseDate: date("2026-10-23T09:01") },
    { ...t, resolvedDate: null },
  ].map((row, index) => ({
    movideskId: index, createdDate: row.createdDate.toISOString(), baseStatus: row.baseStatus, ticketType: 2,
    resolvedDate: row.resolvedDate?.toISOString(), supportMetrics: supportMetrics(row),
    dueDate: t.resolvedDate.toISOString(), firstResponseDate: t.createdDate.toISOString(),
    firstResponseDueDate: t.slaResponseDueDate.toISOString(),
  }));
  const period = { start: date("2026-10-01T00:00"), end: date("2026-10-31T23:59:59.999") };
  const { entries, resolved } = buildOperationalCohorts(rows, period, "allImported");
  assert.equal(entries.length, 6);
  assert.deepEqual(resolved.map(row => row.movideskId), [0, 3, 4, 5]);
  const response = calculateTimestampSla(entries, "response");
  const solution = calculateTimestampSla(resolved, "solution");
  assert.deepEqual([response.within, response.outside, response.unmeasured], [3, 1, 1]);
  assert.deepEqual([solution.within, solution.outside, solution.unmeasured], [1, 1, 1]);
  const october = buildMonthlySla(rows, period.end).at(-1)!;
  assert.deepEqual(october.response, response);
  assert.deepEqual(october.solution, solution);
  const votes = summarizeSurveys([{ surveyResponses: [
    { value: 5, responseDate: "2026-11-01T02:59:59Z" }, { value: 2, responseDate: "2026-10-01T03:00:00Z" },
    { value: 5, responseDate: "2026-11-01T03:00:00Z" },
  ] }], period);
  assert.deepEqual([votes.tickets.length, votes.measured, votes.percentage], [1, 2, 50]);
});

test("apenas a última transição para fechado pelo cliente é aceite", () => {
  const client = event("2026-10-26T09:00", "Fechado", "", 2);
  const team = event("2026-10-26T10:00", "Fechado", "", 1);
  assert.equal(calculate([client]).row.fechado_por, "cliente");
  assert.equal(calculate([client, team]).row.fechado_por, "equipe");
  assert.equal(calculate([]).row.fechado_por, "desconhecido");
});

import test from "node:test";
import assert from "node:assert/strict";
import { initial, interval, buckets, measures, records, periods, teamEffectiveness } from "../src/pages/indicators/model.ts";
test("dez períodos, janelas anteriores, dia útil e limites de histórico", () => {
  const cases = [
    ["2026-12-30", "2026-12-29"],
    ["2026-12-01", "2026-11-01"],
    ["2026-11-01", "2026-10-01"],
    ["2026-12-25", "2026-12-18"],
    ["2026-12-02", "2026-11-02"],
    ["2026-11-02", "2026-09-03"],
    ["2026-10-03", "2026-07-05"],
    ["2026-07-01", "2026-01-01"],
    ["2026-01-01", "2025-01-01"],
    ["2026-12-10", "2026-12-07"],
  ];
  Object.keys(periods).forEach((period, i) => {
    const { current, previous } = interval("2026-12-31", {
      ...initial,
      period,
      de: "2026-12-10",
      ate: "2026-12-12",
    });
    assert.deepEqual([current.from, previous.from], cases[i]);
  });
  assert.equal(interval("2025-01-17", initial).previous, null);
  assert.equal(
    interval("2026-12-28", { ...initial, period: "dia" }, ["2026-12-25"]).current.from,
    "2026-12-24",
  );
  const range = { from: "2026-12-31", to: "2026-12-31" };
  assert.deepEqual(
    ["day", "week", "month", "year"].map((s) => buckets(range, s).length),
    [7, 8, 12, 2],
  );
  assert.equal(buckets({ ...range, from: "2025-01-01" }, "day").length, 60);
});
test("movimentos, avaliações e reaberturas preservam repetições e horas ignoram filtros de cliente e equipe", () => {
  const ticket = {
    ticket: "1",
    cliente: "COAP",
    equipe: "N1",
    conta_indicador: true,
    aberto_em: "2026-12-01",
    resolvido_em: "2026-12-19",
    reaberturas: "2026-12-05:cliente;2026-12-06:agente",
  };
  const a = { ticket: "2", data: "2026-12-01", minutos: 60, pessoa: "Ana", util: true };
  const survey = { ticket: "1", avaliado_em: "2026-12-22", nota: 4 };
  const feed = {
    position: "2026-12-31",
    tickets: [ticket, { ...ticket, conta_indicador: false, ticket: "2" }],
    apont_ticket: [a, a, { ...a, data: "2026-12-31" }],
    csat: [survey, survey],
    permanencia: [],
  };
  const s = measures(feed, { ...initial, cliente: ["COAP"], equipe: ["N1"] })({
    from: "2026-12-01",
    to: "2026-12-31",
  });
  assert.equal(s.ef.length, 1);
  assert.equal(s.available, 8.8);
  assert.equal(s.hours, 2);
  assert.equal(s.csat.length, 2);
  assert.equal(s.reopen.length, 2);
  assert.equal(records(s, "flow").length, 2);
});

test("efetividade do Desempenho usa o mesmo mês publicado, dias úteis e corte do dia atual", () => {
  const totals = { today: "2026-12-03", days: [
    { date: "2026-11-10", minutes: 60, people: 1 },
    { date: "2026-12-01", minutes: 300, people: 2 },
    { date: "2026-12-02", minutes: 60, people: 0 },
    { date: "2026-12-03", minutes: 360, people: 1 },
  ] };
  assert.equal(teamEffectiveness(totals, {from: "2026-11-01", to: "2026-11-30"}).available, 1214.7);
  assert.equal(teamEffectiveness(totals, {from: "2026-11-10", to: "2026-11-30"}).available, 8.8);
  assert.deepEqual(teamEffectiveness(totals, {from: "2026-12-01", to: "2026-12-31"}),
    { hours: 6, available: 17.6, percentage: 34.1 });
});

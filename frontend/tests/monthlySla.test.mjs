import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const compile = name => ts.transpileModule(readFileSync(new URL(`../src/utils/${name}.ts`, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const uri = code => "data:text/javascript," + encodeURIComponent(code);
const { buildMonthlySla } = await import(uri(compile("monthlySla")
  .replace('"./timestampSla"', JSON.stringify(uri(compile("timestampSla"))))));

const end = new Date(2026, 11, 15, 23, 59, 59, 999);
const date = (month, day, hour = 12, year = 2026) => new Date(year, month - 1, day, hour).toISOString();
const ticket = (id, fields = {}) => ({
  id, category: "Problema", createdDate: date(10, 1),
  firstResponseDueDate: date(10, 1, 14), firstResponseDate: date(10, 1, 13),
  ...fields,
});
const bucket = (history, month) => history.find(row => row.month === month);

test("12 meses ordenados, sem inventar medições, incluindo a virada do ano", () => {
  const history = buildMonthlySla([], new Date("2027-02-01T00:00:00-03:00"));
  assert.equal(history.length, 12);
  assert.equal(history[0].month, "2026-03");
  assert.equal(history.at(-1).month, "2027-02");
  assert.ok(history.every(row => row.response.percentage === null && row.solution.percentage === null));
});

test("SLA de resposta segue abertura e SLA de solução segue resolução", () => {
  const records = [
    ticket(1, { resolvedDate: date(11, 5), dueDate: date(11, 6) }),
    ticket(2, { createdDate: date(10, 2), firstResponseDate: date(10, 3), firstResponseDueDate: date(10, 2), resolvedDate: date(11, 7), dueDate: date(11, 6) }),
    ticket(3, { createdDate: date(12, 1), firstResponseDate: date(12, 2), firstResponseDueDate: date(12, 3), resolvedDate: date(12, 20), dueDate: date(12, 21) }),
    ticket(4, { createdDate: date(12, 16), firstResponseDate: date(12, 16), firstResponseDueDate: date(12, 17) }),
  ];
  const history = buildMonthlySla(records, end);
  assert.equal(bucket(history, "2026-10").response.percentage, 50);
  assert.equal(bucket(history, "2026-10").solution.percentage, null);
  assert.equal(bucket(history, "2026-11").solution.percentage, 50);
  assert.deepEqual(bucket(history, "2026-11").solution.measuredTickets.map(t => t.id), [1, 2]);
  assert.equal(bucket(history, "2026-12").response.percentage, 100);
  assert.deepEqual(bucket(history, "2026-12").response.measuredTickets.map(t => t.id), [3]);
  assert.equal(bucket(history, "2026-12").solution.percentage, null);
});

test("taxa zero é medição real; sem prazo, cancelados e categorias excluídas não distorcem o denominador", () => {
  const records = [
    ticket(1, { firstResponseDate: date(10, 2), resolvedDate: date(10, 9), dueDate: date(10, 8) }),
    ticket(2, { firstResponseDate: null, resolvedDate: date(10, 9), dueDate: null }),
    ticket(3, { baseStatus: "Canceled", resolvedDate: null }),
    ticket(4, { category: "Adequação", firstResponseDate: null, resolvedDate: date(10, 7), dueDate: date(10, 8) }),
  ];
  const row = bucket(buildMonthlySla(records, end), "2026-10");
  assert.equal(row.response.percentage, 0);
  assert.equal(row.response.measured, 1);
  assert.equal(row.solution.percentage, 0);
  assert.equal(row.solution.measured, 1);
  assert.equal(row.response.unmeasured, 2);
  assert.equal(row.solution.unmeasured, 1);
});

test("resolução dentro da janela inclui aberturas anteriores ao histórico e ignora datas inválidas", () => {
  const records = [
    ticket(1, { createdDate: date(12, 10, 12, 2025), resolvedDate: date(1, 2), dueDate: date(1, 3) }),
    ticket(2, { createdDate: "invalid", resolvedDate: "invalid" }),
  ];
  const history = buildMonthlySla(records, end);
  assert.equal(history[0].response.percentage, null);
  assert.equal(history[0].solution.percentage, 100);
  assert.deepEqual(history[0].solution.measuredTickets.map(t => t.id), [1]);
});

test("SLA atribui o fim da noite ao mês de Brasília e respeita o instante de corte", () => {
  const cutoff = new Date("2027-01-01T02:59:59.999Z");
  const data = [0, 1].map(i => ticket(i, {
    createdDate: new Date(cutoff.getTime() + i).toISOString(),
    firstResponseDueDate: "2027-01-02T05:00:00Z", firstResponseDate: "2027-01-01T04:00:00Z",
  }));
  const last = buildMonthlySla(data, cutoff).at(-1);
  assert.equal(last.month, "2026-12");
  assert.deepEqual(last.response.measuredTickets.map(t => t.id), [0]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { coordinationDateBoundary, coordinationMonthKey, coordinationRollingStart, coordinationMonthStart } from "../src/domain/CoordinationPeriod";

test("o recorte da Central inclui todo o último dia civil em Brasília", () => {
  assert.equal(coordinationDateBoundary("2026-11-01")?.toISOString(), "2026-11-01T03:00:00.000Z");
  assert.equal(coordinationDateBoundary("2026-11-30", true)?.toISOString(), "2026-12-01T02:59:59.999Z");
  assert.equal(coordinationMonthKey(new Date("2026-12-01T02:59:59.999Z")), "2026-11");
  assert.equal(coordinationMonthKey(new Date("2026-12-01T03:00:00.000Z")), "2026-12");
});

test("datas inválidas não viram filtros de outro mês", () => {
  assert.equal(coordinationDateBoundary("2026-02-30"), null);
  assert.equal(coordinationDateBoundary("2026-2-18"), null);
  assert.equal(coordinationDateBoundary(undefined, true), null);
});

test("períodos móveis incluem o primeiro dia completo e o dia de hoje em Brasília", () => {
  const now = new Date("2027-01-01T02:59:59.999Z");
  assert.equal(coordinationRollingStart(7, now).toISOString(), "2026-12-25T03:00:00.000Z");
  assert.equal(coordinationRollingStart(30, now).toISOString(), "2026-12-02T03:00:00.000Z");
  assert.equal(coordinationMonthStart(1, now).toISOString(), "2026-12-01T03:00:00.000Z");
});

test("mês iniciado no dia 1 mesmo ao voltar de março para fevereiro no dia 31", () => {
  assert.equal(coordinationMonthStart(2, new Date("2028-03-31T21:00Z")).toISOString(), "2028-02-01T03:00:00.000Z");
});

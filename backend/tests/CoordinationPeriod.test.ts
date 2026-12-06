import assert from "node:assert/strict";
import { test } from "node:test";
import { coordinationDateBoundary, coordinationMonthKey } from "../src/domain/CoordinationPeriod";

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

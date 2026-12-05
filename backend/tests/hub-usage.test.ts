import assert from "node:assert/strict";
import test from "node:test";
import { parseHubUsageRange, parseUsageSample, planHubUsageSample } from "../src/domain/HubUsage";

const trackerId = "a".repeat(32);
const otherTrackerId = "b".repeat(32);
const tickets = "/operacao/tickets";
const reports = "/relatorios";
const previous = { sessionId: 1, trackerId, sequence: 3, routine: tickets, observedAt: new Date("2026-12-05T13:00:00Z") };
const next = { sessionId: 1, trackerId, sequence: 4, routine: reports, resumed: false };
const instant = new Date("2026-12-05T13:00:30Z");

test("o tempo entre sinais pertence à rotina que estava aberta", () => {
  assert.deepEqual(planHubUsageSample(previous, next, instant), [
    { day: "2026-12-05", routine: tickets, start: previous.observedAt, end: instant },
    { day: "2026-12-05", routine: reports, start: instant, end: instant },
  ]);
});

test("um sinal de pausa encerra a contagem e o retorno começa um novo intervalo", () => {
  assert.deepEqual(planHubUsageSample(previous, { ...next, routine: null }, instant), [
    { day: "2026-12-05", routine: tickets, start: previous.observedAt, end: instant },
  ]);
  assert.deepEqual(planHubUsageSample(previous, { ...next, resumed: true }, instant), [
    { day: "2026-12-05", routine: reports, start: instant, end: instant },
  ]);
});

test("ignora sinais atrasados e impede sobreposição entre abas ou sessões", () => {
  assert.equal(planHubUsageSample(previous, { ...next, sequence: 3 }, instant), null);
  assert.equal(planHubUsageSample(previous, { ...next, trackerId: otherTrackerId, routine: null }, instant), null);
  for (const newContext of [{ trackerId: otherTrackerId }, { sessionId: 2 }]) {
    assert.deepEqual(planHubUsageSample(previous, { ...next, ...newContext }, instant), [
      { day: "2026-12-05", routine: reports, start: instant, end: instant },
    ]);
  }
});

test("uma interrupção maior que a janela de presença não gera tempo estimado", () => {
  const late = new Date("2026-12-05T13:01:16Z");
  assert.deepEqual(planHubUsageSample(previous, next, late), [
    { day: "2026-12-05", routine: reports, start: late, end: late },
  ]);
});

test("divide tempo de uma rotina na meia-noite de Brasília", () => {
  const before = new Date("2026-12-05T02:59:45Z");
  const midnight = new Date("2026-12-05T03:00:00Z");
  const after = new Date("2026-12-05T03:00:15Z");
  assert.deepEqual(planHubUsageSample({ ...previous, observedAt: before }, { ...next, routine: tickets }, after), [
    { day: "2026-12-04", routine: tickets, start: before, end: midnight },
    { day: "2026-12-05", routine: tickets, start: midnight, end: after },
  ]);
});

test("aceita somente rotinas conhecidas e recortes válidos", () => {
  assert.ok(parseUsageSample(next));
  for (const routine of [`${tickets}?id=123`, "/operacao/tickets/123", "constructor", undefined]) {
    assert.equal(parseUsageSample({ ...next, routine }), null);
  }
  assert.equal(parseUsageSample({ ...next, sequence: "4" }), null);
  assert.equal(parseUsageSample({ ...next, routine: null, resumed: true }), null);
  assert.deepEqual(parseHubUsageRange("2026-12-01", "2026-12-05", "1"), { from: "2026-12-01", to: "2026-12-05", userId: 1 });
  assert.equal(parseHubUsageRange("2026-02-30", "2026-12-05", "1"), null);
  assert.equal(parseHubUsageRange("2026-12-06", "2026-12-05", "1"), null);
  assert.equal(parseHubUsageRange("2026-12-01", "2026-12-05", ["1"]), null);
});

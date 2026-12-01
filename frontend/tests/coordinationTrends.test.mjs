import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const compile = name => ts.transpileModule(readFileSync(new URL(`../src/utils/${name}.ts`, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleUrl = code => "data:text/javascript," + encodeURIComponent(code);
const periodUrl = moduleUrl(compile("coordinationPeriod"));
const { coordinationPresetRange, coordinationRangeDays, groupCoordinationTimeline } = await import(periodUrl);
const { buildCoordinationSlaTrend, measuredCoordinationSlaRows } = await import(moduleUrl(
  compile("coordinationSlaTrend").replace('"./coordinationPeriod"', JSON.stringify(periodUrl)),
));
const { formatSlaCompliance, resolveCoordinationSlaHealth } = await import(moduleUrl(compile("coordinationSlaHealth")));
const november = { startDate: "2026-11-01", endDate: "2026-11-30" };

test("Saúde SLA × OLA corrige a composição recebida de um backend antigo", () => {
  const health = {
    score: 90.7, status: "stable", formula: "25% OLA Suporte + 30% OLA Fábrica + 30% SLA Total + 15% Qualidade dos vínculos",
    components: [
      { key: "support", score: 42.9, weight: 25 },
      { key: "factory", label: "OLA Fábrica", score: 144.4, weight: 30, detail: "13 de 9 concluídas dentro do limite" },
      { key: "total", score: 88.9, weight: 30 },
      { key: "data", score: 66.7, weight: 15 },
    ],
    alerts: [],
  };
  const fixed = resolveCoordinationSlaHealth(health, { factoryWithinOla: 13, bugsWithTask: 14 });
  assert.equal(fixed.score, 75.3);
  assert.equal(fixed.status, "attention");
  assert.deepEqual(fixed.components[1], {
    key: "factory", label: "OLA Desenvolvimento", score: 92.9, weight: 30, detail: "13 de 14 dentro do limite",
  });
  assert.equal(formatSlaCompliance(13, 14), "92,9%");
  assert.equal(formatSlaCompliance(0, 14), "0%");
  assert.equal(formatSlaCompliance(0, 0), "N/D");
});

test("Mês passado usa o mês civil em Brasília, incluindo virada do ano e fevereiro bissexto", () => {
  assert.deepEqual(coordinationPresetRange("lastMonth", new Date("2026-12-01T03:00:00Z")), november);
  assert.deepEqual(coordinationPresetRange("lastMonth", new Date("2026-12-01T02:59:59Z")), {
    startDate: "2026-10-01", endDate: "2026-10-31",
  });
  assert.deepEqual(coordinationPresetRange("lastMonth", new Date("2027-01-06T15:00:00Z")), {
    startDate: "2026-12-01", endDate: "2026-12-31",
  });
  assert.deepEqual(coordinationPresetRange("lastMonth", new Date("2028-03-01T03:00:00Z")), {
    startDate: "2028-02-01", endDate: "2028-02-29",
  });
  assert.equal(coordinationRangeDays(november), 30);
  assert.equal(coordinationRangeDays({ startDate: "2026-02-30", endDate: "2026-03-05" }), 0);
  assert.equal(coordinationRangeDays({ startDate: "2026-11-30", endDate: "2026-11-01" }), 0);
  assert.equal(coordinationRangeDays(coordinationPresetRange("7d", new Date("2026-12-01T03:00:00Z"))), 7);
  assert.equal(coordinationRangeDays(coordinationPresetRange("60d", new Date("2026-12-01T03:00:00Z"))), 60);
  assert.equal(coordinationPresetRange("year", new Date("2026-12-01T03:00:00Z")).startDate, "2026-01-01");
});

test("recorte de um mês gera semanas com limites locais e mantém semanas sem abertura", () => {
  const opened = [
    "2026-11-01T02:59:59.999Z", "2026-11-01T03:00:00Z", "2026-11-09T02:59:59Z",
    "2026-12-01T02:59:59.999Z", "2026-12-01T03:00:00Z",
  ];
  const { grain, buckets } = groupCoordinationTimeline(opened, november, value => value);
  assert.equal(grain, "week");
  assert.deepEqual(buckets.map(({ startDate, endDate, items }) => [startDate, endDate, items]), [
    ["2026-11-01", "2026-11-01", [opened[1]]],
    ["2026-11-02", "2026-11-08", [opened[2]]],
    ["2026-11-09", "2026-11-15", []],
    ["2026-11-16", "2026-11-22", []],
    ["2026-11-23", "2026-11-29", []],
    ["2026-11-30", "2026-11-30", [opened[3]]],
  ]);
  assert.deepEqual(groupCoordinationTimeline([opened[0]], november, value => value).buckets, []);
});

test("a evolução usa dias em recortes curtos e meses em recortes longos", () => {
  const opened = ["2026-11-05T15:00:00Z"];
  const daily = groupCoordinationTimeline(opened, { startDate: "2026-11-04", endDate: "2026-11-05" }, value => value);
  assert.equal(daily.grain, "day");
  assert.deepEqual(daily.buckets.map(bucket => bucket.items.length), [0, 1]);

  const monthly = groupCoordinationTimeline(opened, { startDate: "2026-10-15", endDate: "2026-12-05" }, value => value);
  assert.equal(monthly.grain, "month");
  assert.deepEqual(monthly.buckets.map(bucket => [bucket.startDate, bucket.endDate, bucket.items.length]), [
    ["2026-10-15", "2026-10-31", 0], ["2026-11-01", "2026-11-30", 1], ["2026-12-01", "2026-12-05", 0],
  ]);
});

test("SLA por abertura usa a base mensurável de cada indicador e diferencia ausência de 0%", () => {
  const rows = [
    { movideskId: 1, ticketCreatedAt: "2026-11-05T14:00:00Z", taskConcludedAt: null, supportPct: 20, factoryPct: 60, totalPct: 70 },
    { movideskId: 2, ticketCreatedAt: "2026-11-05T15:00:00Z", taskConcludedAt: "2026-11-07T12:00:00Z", supportPct: 150, factoryPct: 40, totalPct: 120 },
    { movideskId: 3, ticketCreatedAt: "2026-11-10T15:00:00Z", taskConcludedAt: null, supportPct: 25, factoryPct: 120, totalPct: 110 },
    { movideskId: 4, ticketCreatedAt: "2026-12-01T03:00:00Z", taskConcludedAt: null, supportPct: 70, factoryPct: 80, totalPct: 90 },
  ];
  const trend = buildCoordinationSlaTrend(rows, november);
  const rates = trend.data.map(row => [row.supportWithinPct, row.factoryWithinPct, row.totalWithinPct]);
  assert.deepEqual(rates.slice(0, 4), [[null, null, null], [50, 100, 0], [100, 0, null], [null, null, null]]);
  assert.deepEqual(measuredCoordinationSlaRows(trend.buckets[1].items, "totalWithinPct").map(row => row.movideskId), [2]);
});

test("resposta SLA legada usa as datas das Tasks quando disponíveis e mantém o recorte", () => {
  const rows = [
    { movideskId: 1, taskCreatedAt: "2026-11-03T14:00:00Z", taskConcludedAt: null, supportPct: 10, factoryPct: 10, totalPct: 10 },
    { movideskId: 2, taskCreatedAt: "2026-11-04T14:00:00Z", taskConcludedAt: "2026-11-05T16:00:00Z", supportPct: 120, factoryPct: 140, totalPct: 140 },
    { movideskId: 3, taskCreatedAt: "2026-12-01T03:00:00Z", taskConcludedAt: null, supportPct: 20, factoryPct: 10, totalPct: 20 },
  ];
  const trend = buildCoordinationSlaTrend(rows, november);
  assert.equal(trend.source, "task");
  assert.equal(trend.grain, "week");
  assert.deepEqual(trend.data[1], {
    month: "2026-11-02", label: "02/11–08/11", supportWithinPct: 50, factoryWithinPct: 0, totalWithinPct: 0,
  });
  assert.deepEqual(measuredCoordinationSlaRows(trend.buckets[1].items, "factoryWithinPct", true).map(row => row.movideskId), [2]);
  assert.equal(trend.buckets.flatMap(bucket => bucket.items).length, 2);
});

test("resposta SLA só com totais mensais preserva as três séries e retira meses de fora", () => {
  const monthly = [
    { month: "2026-10", label: "out de 26", total: 1, concluded: 0, supportWithinPct: 100, factoryWithinPct: 0, totalWithinPct: 0 },
    { month: "2026-11", label: "nov de 26", total: 14, concluded: 9, supportWithinPct: 42.9, factoryWithinPct: 88.9, totalWithinPct: 88.9 },
  ];
  const trend = buildCoordinationSlaTrend([], november, monthly);
  assert.equal(trend.source, "monthly");
  assert.deepEqual(trend.data, [{
    month: "2026-11", label: "nov de 26", supportWithinPct: 42.9, factoryWithinPct: 88.9, totalWithinPct: 88.9,
  }]);
});

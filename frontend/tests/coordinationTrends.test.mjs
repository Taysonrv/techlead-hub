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
const november = { startDate: "2026-11-01", endDate: "2026-11-30" };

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

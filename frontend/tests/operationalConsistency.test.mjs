import assert from "node:assert/strict";
import { test } from "node:test";
import { brasiliaDateKey, coordinationPresetRange, coordinationRangeDays, validOperationalRange } from "../src/utils/coordinationPeriod.ts";
import { drilldownRows, separateProtocol } from "../src/utils/drilldownRows.ts";
import { taskExportFields } from "../src/utils/exportTask.ts";

test("períodos móveis contam hoje uma única vez, mesmo na virada do ano em UTC", () => {
  const now = new Date("2027-01-01T01:30:00Z");
  assert.equal(brasiliaDateKey(now), "2026-12-31");
  for (const n of [7, 30, 60, 90]) {
    const range = coordinationPresetRange(n + "d", now);
    assert.equal(range.endDate, "2026-12-31");
    assert.equal(coordinationRangeDays(range), n);
  }
  assert.equal(coordinationPresetRange("7d", now).startDate, "2026-12-25");
});

test("período personalizado aceita ano bissexto e rejeita datas inválidas, invertidas ou futuras", () => {
  const valid = (startDate, endDate) => validOperationalRange({startDate, endDate}, "2028-03-01");
  assert.ok(valid("2028-02-29", "2028-02-29"));
  assert.equal(valid("2027-02-29", "2028-03-01"), false);
  assert.equal(valid("2028-03-01", "2028-02-29"), false);
  assert.equal(valid("2028-03-01", "2028-03-02"), false);
  assert.equal(valid("", "2028-03-01"), false);
});

test("a busca lateral combina acentos, protocolo, número com # e situação", () => {
  const rows = [{movideskId: 853901, client: "São José", open: true}, {movideskId: 853902, protocol: "ABC/9", owner: "José"}];
  const find = (query, status = "all") => drilldownRows(rows, {query, status}, row => row.open);
  assert.deepEqual(find("jose", "open"), [rows[0]]);
  assert.deepEqual(find("sao jose"), [rows[0]]);
  assert.deepEqual(find("#853902"), [rows[1]]);
  assert.deepEqual(find("abc/9"), [rows[1]]);
  assert.deepEqual(find("josé", "closed"), [rows[1]]);
});

test("Excel usa vínculo do Azure ou número explícito, nunca a chave interna do ticket", () => {
  assert.equal(taskExportFields({id: 44, movideskId: 853901})[0], null);
  assert.deepEqual(taskExportFields({id: 44, taskNumber: 202, taskStatus: "Aberto"}), [202, "Aberto", undefined]);
  assert.deepEqual(taskExportFields({id: 44, azureWorkItem: {id: 201, state: "Concluído", deliveredVersion: "7.18"}}), [201, "Concluído", "7.18"]);
});

test("a lateral só exibe o protocolo quando ele complementa o número do ticket", () => {
  for (const protocol of [null, " ", "853906", " #853906 ", "# 853906"]) {
    assert.equal(separateProtocol({movideskId: 853906, protocol}), undefined);
  }
  assert.equal(separateProtocol({movideskId: 853906, protocol: " REF-853906 "}), "REF-853906");
});

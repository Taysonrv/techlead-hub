import assert from "node:assert/strict";
import test from "node:test";
import { operationalRisk } from "../src/domain/OperationalRisk";
import { solutionSlaSignals } from "../src/domain/SolutionSlaAlerts";

const now = new Date("2026-12-11T15:00:00Z");
const at = (hours: number) => new Date(+now + hours * 3_600_000);
const ticket = {
  status: "Em andamento", baseStatus: "InAttendance", ticketType: 2, createdDate: at(-240),
  taskNumber: 123, taskStatus: null, owner: "Analista", ownerTeam: "SIMER N2", category: "Problema",
  justification: null, reopenedDate: null, slaPaused: false, slaSolutionDueDate: null, dueDate: null,
};
const task = {
  id: 123, state: "Active", workItemType: "Correção Clientes", deliveredVersion: null, blockedProcess: false,
  criticality: null, assignedToName: "Desenvolvedor", prioritized: false, stateChangedAt: at(-200), azureChangedAt: at(-1),
};
type Change = Partial<Parameters<typeof operationalRisk>[0]>;
const assess = (change: Change = {}, update: Partial<typeof task> = {}) => operationalRisk({ ...ticket, ...change }, { ...task, ...update }, false, now);

test("riscos e sino respeitam as mesmas faixas e rejeitam prazos anteriores à abertura", () => {
  for (const hours of [-241, -1, 0, 2, 8, 9]) {
    const input = { ...ticket, dueDate: at(hours) };
    const signals = solutionSlaSignals({ ...input, ownerHistories: [] }, now);
    const risks = assess(input);
    assert.equal(risks.length, signals.length);
    assert.deepEqual(risks.map(r => r.level), hours < -240 || hours > 8 ? [] : [hours <= 0 ? "vencido" : hours <= 2 ? "critico" : "atencao"]);
  }
  assert.deepEqual(assess({ status: "Em andamento", baseStatus: "Closed", dueDate: at(-1) }), []);
  assert.deepEqual(assess({ slaPaused: true, dueDate: at(-1) }), []);
});

test("primeira resposta registrada ou dispensada e retorno genérico não produzem atrasos", () => {
  const due = { slaResponseDueDate: at(-1) };
  assert.equal(assess(due)[0]?.level, "vencido");
  for (const extra of [{ slaRealResponseDate: at(-2) }, { responseSlaIndicator: "Cumprido" }, { slaPaused: true }]) {
    assert.deepEqual(assess({ ...due, ...extra }), []);
  }
  const waiting = { status: "Aguardando", baseStatus: "Stopped", lastUpdate: at(-72) };
  assert.equal(assess({ ...waiting, justification: "Retorno do cliente" }).length, 1);
  assert.equal(assess({ ...waiting, status: "Aguardando » Retorno do cliente" }).length, 1);
  for (const extra of [{ justification: "Terceiros" }, { status: "Aguardando retorno" }, { justification: "Retorno do cliente", lastActionDate: at(-1) }]) {
    assert.deepEqual(assess({ ...waiting, ...extra }), []);
  }
});

test("um bloqueio antigo não torna crítica uma tarefa concluída ou cancelada; alterações recentes reiniciam a contagem", () => {
  for (const state of ["4 - CANCELADO", "Closed", "3 - CONCLUÍDO", "Removed"]) {
    assert.deepEqual(assess({}, { state, blockedProcess: true, prioritized: true }), []);
    assert.deepEqual(assess({ taskStatus: state }, { blockedProcess: true }), []);
  }
  assert.deepEqual(assess({}, { prioritized: true }), []);
  assert.equal(assess({}, { prioritized: true, azureChangedAt: at(-168) })[0]?.level, "critico");
  assert.equal(assess({}, { blockedProcess: true })[0]?.source, "azure");
  assert.equal(operationalRisk({ ...ticket, taskNumber: null }, null, true, now)[0]?.level, "atencao");
  const delivered = { ...task, state: "Done", deliveredVersion: "7.18.42" };
  assert.equal(operationalRisk(ticket, delivered, false, now)[0]?.level, "atencao");
  assert.deepEqual(operationalRisk(ticket, { ...delivered, workItemType: "APOIO" }, false, now), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { solutionSlaSignals } from "../src/domain/SolutionSlaAlerts";
import { slaQueueNotifications, slaQueueOwner } from "../src/services/SolutionSlaAlertService";

const now = new Date("2026-12-08T15:00:00Z");
const at = (hours: number) => new Date(+now + hours * 3_600_000);
const n1 = "SUPORTE SIMER | N1";
const n2 = "SUPORTE SIMER | N2";
const entry = (hours: number, ownerTeam: string | null = n1) => ({ ownerTeam, changedDate: at(hours) });
const ticket = {
  createdDate: at(-200), reopenedDate: null, baseStatus: "InAttendance", status: "Em andamento",
  justification: null, category: "Problema", ownerTeam: n1, ownerHistories: [], slaPaused: false,
  dueDate: at(9), slaSolutionDueDate: null,
};
type Overrides = Partial<Parameters<typeof solutionSlaSignals>[0]>;
const bands = (patch: Overrides) => solutionSlaSignals({ ...ticket, ...patch }, now).map(s => s.band);

test("avisa ao cruzar 8h, 2h e o prazo oficial, com fallback para a importação anterior", () => {
  assert.deepEqual(bands({}), []);
  for (const [hours, band] of [[8, "warning"], [2.01, "warning"], [2, "critical"], [0.01, "critical"], [0, "overdue"], [-1, "overdue"]] as const) {
    assert.deepEqual(bands({ slaSolutionDueDate: at(hours) }), [band]);
  }
  assert.deepEqual(bands({ dueDate: at(1) }), ["critical"]);
  assert.deepEqual(bands({ dueDate: null }), []);
});

test("pausas e encerramentos retiram os dois sinais; categorias fora do SLA não vencem", () => {
  for (const patch of [{ status: "Fechado" }, { status: "Cancelado" }, { slaPaused: true }, { baseStatus: "Stopped" },
    { status: "Aguardando", justification: "Retorno do cliente" }]) {
    assert.deepEqual(bands({ dueDate: at(-10), ownerHistories: [entry(-48)], ...patch }), []);
  }
  for (const category of ["Solicitação de serviço", "Adequação", "Solicitação", null]) {
    assert.deepEqual(bands({ dueDate: at(1), category }), []);
  }
});

test("usa somente a permanência demonstrada no N1 atual, inclusive sem prazo de SLA", () => {
  assert.deepEqual(bands({ dueDate: null, ownerHistories: [entry(-25), entry(-1)] }), ["handoff"]);
  assert.deepEqual(bands({ dueDate: at(1), ownerHistories: [entry(-25)] }), ["critical", "handoff"]);
  for (const patch of [{ ownerHistories: [] }, { ownerHistories: [entry(-24)] },
    { ownerHistories: [entry(-72), entry(-50, n2), entry(-1)] }, { ownerTeam: n2, ownerHistories: [entry(-50)] },
    { ownerHistories: [entry(-50), entry(-25, null)] }, { ownerHistories: [entry(-50)], reopenedDate: at(-1) },
    { ownerHistories: [entry(-50), entry(-50, n2)] }]) {
    assert.deepEqual(bands(patch), []);
  }
});

test("escopo dos analistas respeita o vínculo explícito e gestores recebem a equipe", () => {
  const viewer = { name: "Tayson Araujo", movideskOwnerName: "Outro Analista" };
  assert.deepEqual(slaQueueOwner({ ...viewer, role: "ANALISTA" }).owner?.in, ["Outro Analista"]);
  for (const role of ["ADMIN", "COORDENADOR"] as const) assert.deepEqual(slaQueueOwner({ ...viewer, role }), {});
});

test("sino agrupa ocorrências e mantém a leitura até a mudança de faixa ou a chegada de novo alerta", () => {
  const item = { movideskId: 101, client: "COAP", owner: "Analista", subject: "Teste", deadline: at(1),
    signals: solutionSlaSignals({ ...ticket, dueDate: at(1) }, now) };
  const queue = { items: [item], scope: "mine", checkedAt: now };
  const [alert] = slaQueueNotifications(queue);
  assert.match(alert!.path, /fila=sla&alerta=critical/);
  assert.equal(slaQueueNotifications({ ...queue, checkedAt: at(0.5) })[0]!.key, alert!.key);
  const next = { ...item, movideskId: 102, signals: solutionSlaSignals({ ...ticket, dueDate: at(2) }, now) };
  const both = slaQueueNotifications({ ...queue, items: [next, item] });
  assert.equal(both.length, 1);
  assert.match(both[0]!.message, /^2 atendimento/);
  assert.notEqual(both[0]!.key, alert!.key);
  assert.deepEqual(slaQueueNotifications({ ...queue, items: [] }), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { selectPortfolio, months, results, csv } from "../src/pages/implementation/portfolio.ts";

const filters = { from: "2026-11-01", to: "2026-12-17", phase: "implementation", person: 0, client: "", scope: "Carteira" };
const base = { client: "CAMP", phase: "implementation", created: "2026-10-10", participants: [1], assigned: [], team: true };
const data = {
  today: filters.to, config: { projects: [{ client: "CAMP", forecast: "2026-12-01", consultants: [1] }] },
  tickets: [
    { ...base, id: 1, open: true, support: true, assigned: [1] },
    { ...base, id: 2, completed: "2026-12-11", hours: 5, sla: "within" },
    { ...base, id: 3, created: "2026-12-03", completed: "2026-12-05", hours: null, sla: "unmeasured", team: false, participants: [] },
    { ...base, id: 4, completed: "2026-10-20" },
    { ...base, id: 5, phase: "production", open: true },
  ],
  tasks: [{ ...base, id: 10, active: true, linked: [1] }, { ...base, id: 11, active: true, linked: [] }],
};
test("backlog permanece, abertura e solução usam a data de cada evento", () => {
  const v = selectPortfolio(data, filters, 1);
  assert.deepEqual(v.tickets.map(t => t.id), [1, 2, 3]);
  assert.deepEqual(v.opened.map(t => t.id), [3]);
  assert.deepEqual(v.solved.map(t => t.id), [2, 3]);
  assert.ok(v.summaries[0].atRisk);
  const series = months(filters.from, filters.to, v.opened, v.solved);
  assert.deepEqual(series.map(m => m.sla), ["—", "100%"]);
  assert.equal(results(v.solved).average, "5 h");
  assert.equal(results(v.solved).coverage, "1 no prazo de 1 medidos");
});
test("participação, responsabilidade e compartilhamento têm filtros independentes", () => {
  const view = (scope, id = 1) => selectPortfolio(data, { ...filters, scope }, id);
  assert.deepEqual(view("Equipe").tickets.map(t => t.id), [1, 2]);
  assert.deepEqual(view("Compartilhados").tasks.map(t => t.id), [10]);
  assert.deepEqual(view("Minha operação").tickets.map(t => t.id), [1]);
  assert.deepEqual(view("Minha operação", 2).tickets, []);
});
test("exportação mantém acentuação, aspas e neutraliza fórmulas", () => {
  assert.equal(csv([['ação "1"', " =1+2", "@A2"]]), '\uFEFF"ação ""1""";"\' =1+2";"\'@A2"');
});

test("administradores e coordenadores acessam a Central sem trocar de área", async () => {
  const { canAccessRoutine, isImplementationWorkspace } = await import("../src/utils/routineAccess.ts");
  for (const role of ["ADMIN", "COORDENADOR"]) {
    for (const permissions of [null, [], ["dashboard"], ["coordination"]]) {
      const user = { role, permissions };
      assert.equal(canAccessRoutine(user, "implementation"), true);
      assert.equal(isImplementationWorkspace(user), false);
    }
  }
  assert.equal(canAccessRoutine({ role: "ANALISTA", permissions: ["coordination"] }, "implementation"), false);
  assert.equal(canAccessRoutine({ role: "COORDENADOR", permissions: ["dashboard"] }, "technical-leadership"), false);
  for (const profile of ["implementation-consultant", "implementation-lead"]) {
    assert.ok(isImplementationWorkspace({ role: "ANALISTA", permissions: [profile] }));
    assert.ok(isImplementationWorkspace({ role: "COORDENADOR", permissions: [profile] }));
  }
});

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

test("a aba de ajustes resgata pendência do Azure sem alterar o saldo ou o período do Movidesk", () => {
  const previous = { ...base, completed: "2026-10-11", open: false, adjustment: "Melhoria" };
  const view = selectPortfolio({ ...data, tickets: [
    { ...previous, id: 11, development: true }, { ...previous, id: 12 },
    { ...previous, id: 13, open: true }, { ...previous, id: 14, phase: "production", development: true },
    { ...previous, id: 15, completed: "2026-12-05" }, { ...previous, id: 16, client: "OUTRO", development: true },
  ] }, filters, 1);
  assert.deepEqual(view.adjustments.map(t => t.id), [11, 13, 15]);
  assert.deepEqual(view.backlog.map(t => t.id), [13]);
  assert.deepEqual(view.solved.map(t => t.id), [15]);
});

test("filtros, pesquisa e CSV diferenciam ausência de tarefa, vínculo Movidesk e andamento do Azure", async () => {
  const { taskFilters, matchesRecord, taskLinkRows } = await import("../src/pages/implementation/portfolio.ts");
  const t = { ...base, subject: "Consulta", id: 61, adjustment: "Adequação", taskLinks: [], status: "Pausado" };
  const link = { id: 78, source: "Azure DevOps", type: "Evolução", state: "Em análise", active: true, blocked: true };
  const done = { ...link, id: 80, blocked: false, active: false, state: "Concluído", done: true, version: "1.2.3" };
  const multi = { ...t, taskLinks: [link, done] };
  assert.ok(taskFilters["Sem tarefa"](t));
  assert.ok(!taskFilters["Todas concluídas"](t));
  assert.ok(!taskFilters["Todas concluídas"](multi));
  assert.ok(taskFilters["Todas concluídas"]({ ...t, taskLinks: [done] }));
  assert.ok(taskFilters["Só no Movidesk"]({ ...t, taskLinks: [{ ...done, source: "Movidesk" }] }));
  assert.ok(taskFilters.Cancelada({ ...t, taskLinks: [{ ...link, state: "Cancelada" }] }));
  assert.ok(!taskFilters["Só no Movidesk"]({ ...t, taskLinks: [link, { ...done, source: "Movidesk" }] }));
  for (const key of ["Com tarefa", "Em andamento", "Bloqueada"]) assert.ok(taskFilters[key](multi));
  for (const q of ["#78", "analise", "pausado", "1.2.3", "adequacao"]) assert.ok(matchesRecord(multi, q));
  assert.ok(matchesRecord({ ...t, client: "COOPERMUTUM" }, "copermutum"));
  const rows = taskLinkRows([multi, t]);
  assert.deepEqual(rows.slice(1).map(r => r[4]), [78, 80, "Sem tarefa"]);
  assert.equal(rows[1][7], "Em análise");
  assert.equal(rows[2][10], "1.2.3");
});

test("matriz de reunião e CSV para Monday contam cada ticket uma vez, incluindo campos vazios e duas tarefas", async () => {
  const { categoryMatrix, mondayCsv } = await import("../src/pages/implementation/portfolio.ts");
  const first = { ...base, id:1, category:"Melhoria",status:"Aberto",subject:'Exemplo, "teste"',owner:"=soma",
    taskLinks:[{id:10,state:"Cancelada",source:"Movidesk"},{id:20,state:"Concluída",source:"Azure DevOps"}] };
  const tickets=[first,first,{...first,id:2,status:"Fechado"},{...first,id:3,category:null,status:null,taskLinks:[]}];
  const result = categoryMatrix(tickets);
  assert.deepEqual(result.statuses,["Aberto","Fechado","Sem status"]);
  assert.deepEqual(result.totals,[1,1,1]);
  assert.deepEqual(result.rows.map(r=>[r.category,r.total]),[["Melhoria",2],["Sem categoria",1]]);
  assert.equal(result.total,3);
  const out = mondayCsv(tickets);
  assert.equal(out.split("\r\n").length,4);
  assert.match(out,/^﻿"Item","ID Movidesk"/);
  assert.ok(out.includes('Exemplo, ""teste""') && out.includes("'=soma") && out.includes("#10") && out.includes("#20"));
});
test("produção e projetos pendentes não entram no consolidado ativo e o histórico continua acessível", () => {
  const portfolio = {...data,config:{projects:[...data.config.projects,{client:"Pendente",consultants:[],pending:true},{client:"Histórico",consultants:[],live:"2026-01-01"}]},
    productionProjects:[{client:"Produção",consultants:[],productionOnly:true}],users:[{id:-1,rosterProjects:["CAMP"]}]};
  assert.deepEqual(selectPortfolio(portfolio,filters,1).summaries.map(s=>s.p.client),["CAMP","Histórico"]);
  assert.deepEqual(selectPortfolio(portfolio,{...filters,phase:"production"},1).summaries.map(s=>s.p.client),["Histórico","Produção"]);
  assert.equal(selectPortfolio(portfolio,{...filters,client:"Pendente"},1).summaries.length,1);
  assert.deepEqual(selectPortfolio(portfolio,{...filters,person:-1},1).summaries.map(s=>s.p.client),["CAMP"]);
});

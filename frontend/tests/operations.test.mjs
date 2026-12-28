import assert from "node:assert/strict";
import {test} from "node:test";
import {attachSignals, selectPortfolio} from "../src/pages/implementation/portfolio.ts";
import {defaultRules, health, monitor} from "../src/pages/implementation/monitoring.ts";
import {dailyWork, dueState, teamsText, timeline, workload, readinessPercent} from "../src/pages/implementation/operations.ts";
import {meetingSheets} from "../src/pages/implementation/meeting.ts";

const today="2026-12-28", asOf=today+"T15:00:00Z";
const f={phase:"implementation",from:"2026-12-01",to:today,scope:"Carteira"};
const p={client:"A",consultants:[2],start:"2026-01-01",live:"",forecast:"2027-01-05"};
const record={id:7,client:"A",phase:f.phase,created:"2026-12-01"};
const signal={...record,sla:"2026-12-29T01:00:00Z",promise:"2026-12-26",agreed:"2026-12-31",
  lastContact:{kind:"request",at:today+"T12:00:00Z",next:today,note:"Registro interno",impact:"Virada"},
  history:[{at:"2026-12-24",before:"2026-12-28",after:"2026-12-26"}]};
const task={...record,title:"Migração",active:true,linked:[12]};
const ticket={...record,id:12,subject:"Atendimento",open:true,participants:[2],creators:[2],taskLinks:[{...task,source:"Azure DevOps"}]};
const person={id:2,name:"Consultor"};
const data=attachSignals({config:{projects:[p]},tickets:[ticket],tasks:[task],users:[person],today,asOf,signals:[signal]});
const view=selectPortfolio(data,f,1),report=monitor(data,view,f);

test("agenda reúne tarefa direta e vinculada uma vez, com dia de Brasília e prazo de três dias",()=>{
  const day=dailyWork(view,today,asOf,today+"T11:00:00Z");
  assert.equal(day.tasks.length,1);
  assert.equal(day.urgent.length,1);
  assert.equal(day.updates.length,1);
  assert.equal(day.urgent[0].expired,false);
  assert.equal(day.urgent[0].todayDue,true);
  assert.equal(day.urgent[0].waiting,true);
  assert.equal(day.urgent[0].latePromise,true);
  assert.equal(day.urgent[0].soon,true);
  const done=dueState({...view.tasks[0],active:false},today,asOf);
  assert.ok(!done.overdue&&!done.due&&!done.soon&&!done.waiting);
  assert.equal(dailyWork(view,today,asOf,asOf).updates.length,0);
});
test("cobrança mantém a anotação interna fora da mensagem e do relatório",()=>{
  assert.match(teamsText(view.tasks),/#7 · A · Migração/);
  assert.doesNotMatch(teamsText(view.tasks),/Registro interno/);
  const sheets=meetingSheets(data,f,view,report);
  assert.doesNotMatch(JSON.stringify(sheets),/Registro interno/);
  assert.equal(sheets.find(s=>s.name==="Desenvolvimento").rows[0].at(-1),1);
  assert.equal(sheets.find(s=>s.name==="Mensal").rows.length,1);
});
test("escopo de cliente e fase separa os sinais da mesma tarefa",()=>{
  const scoped=attachSignals({...data,tasks:[{...task,client:"B"},{...task,phase:"production"}]});
  assert.ok(scoped.tasks.every(t=>!t.signal));
  assert.equal(scoped.tickets[0].taskLinks[0].signal,signal);
});
test("a saúde explica a pontuação e respeita o limite configurado",()=>{
  const state=health(p,[],view.tasks,today,[],defaultRules,asOf);
  assert.equal(state.score,3);
  assert.equal(state.level,"Atenção");
  assert.match(state.reasons.join(" "),/promessa vencida/);
  assert.equal(health(p,[],view.tasks,today,[],{...defaultRules,criticalScore:3},asOf).level,"Crítico");
});
test("equipe, prontidão e linha do tempo usam as referências do projeto",()=>{
  const load=workload(person,report,view,today);
  assert.equal(load.points,3);
  assert.equal(load.active.length,1);
  assert.equal(readinessPercent(["approval","approval","unknown"]),11);
  const events=timeline(p,view.tickets,view.tasks,report);
  assert.equal(events[0].record,view.tasks[0]);
  assert.equal(events.filter(e=>e.label.includes("Promessa")).length,1);
});

import assert from "node:assert/strict";
import {test} from "node:test";
import {advanceClock, attachSignals, selectPortfolio} from "../src/pages/implementation/portfolio.ts";
import {defaultRules, health, monitor} from "../src/pages/implementation/monitoring.ts";
import {agendaReadKey, dailyWork, dueState, teamsText, timeline, workload, readinessPercent} from "../src/pages/implementation/operations.ts";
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

test("bloqueios e vencimentos aparecem nos indicadores mesmo sem contatos ou promessas",()=>{
  const tickets=Array.from({length:19},(_,i)=>({...ticket,id:i+1,due:"2026-12-27T12:00:00Z",overdue:true,taskLinks:[]}));
  const tasks=[{...task,blocked:true},{...task,id:8,blocked:true}];
  const scoped=selectPortfolio({...data,tickets,tasks},f,1);
  const day=dailyWork(scoped,today,asOf,asOf);
  assert.equal(day.urgent.length+day.risks.length,21);
  assert.equal(day.deadlines.expired.tickets.length,19);
  assert.equal(day.deadlines.expired.tasks.length,0);
  assert.deepEqual(day.blocked,tasks);
  assert.deepEqual(day.missingSla,tasks);
  assert.ok(day.commitments.every(c=>!c.registered&&c.items.length===0));
});
test("vencimentos do Movidesk respeitam horário de Brasília, pausas e o limite de três dias",()=>{
  const tickets=[
    {...ticket,id:1,due:"2026-12-29T02:59:00Z",critical:true},
    {...ticket,id:2,due:"2026-12-29T03:00:00Z"},
    {...ticket,id:3,due:"2027-01-01T02:59:59Z"},
    {...ticket,id:4,due:"2027-01-01T03:00:00Z"},
    {...ticket,id:5,due:asOf,paused:true},
    {...ticket,id:6,due:asOf,open:false},
    {...ticket,id:7,due:asOf,critical:true,overdue:true},
  ];
  const scoped=selectPortfolio({...data,tickets},f,1);
  const day=dailyWork(scoped,today,asOf,asOf);
  const ids=items=>items.map(r=>r.id);
  assert.deepEqual(ids(day.deadlines.expired.tickets),[7]);
  assert.deepEqual(ids(day.deadlines.today.tickets),[1,7]);
  assert.deepEqual(ids(day.deadlines.soon.tickets),[2,3]);
  assert.deepEqual(ids(day.critical),[1,7]);
  assert.deepEqual(ids(day.risks),[1,7]);
  assert.deepEqual(ids(day.deadlines.today.tasks),[7]);
});
test("ticket com prazo vencido durante a consulta passa a contar sem nova sincronização",()=>{
  const pending={...ticket,due:asOf,overdue:false};
  const current=advanceClock({...data,tickets:[pending,{...pending,id:15,paused:true},{...pending,id:16,open:false}]},"2026-12-28T15:01:00Z");
  assert.deepEqual(current.tickets.map(t=>t.overdue),[true,false,false]);
  assert.equal(pending.overdue,false);
  const day=dailyWork(selectPortfolio(current,f,1),today,current.asOf,asOf);
  assert.equal(day.deadlines.expired.tickets[0].id,ticket.id);
  assert.equal(advanceClock(current,asOf),current);
});
test("um ticket e sua tarefa com SLAs vencidos contam separadamente e não duplicam prioridades",()=>{
  const tickets=[{...ticket,due:"2026-12-27T10:00:00Z",overdue:true,critical:true}];
  const signals=[{...signal,sla:tickets[0].due,promise:today,lastRequest:asOf,lastContact:{kind:"reply",next:null}}];
  const scoped=selectPortfolio(attachSignals({...data,tickets,signals,tasks:[{...task,blocked:true}]}),f,1);
  const day=dailyWork(scoped,today,asOf,asOf);
  assert.equal(day.risks.length,1);
  assert.equal(day.urgent.length,1);
  assert.equal(day.deadlines.expired.tickets.length,1);
  assert.equal(day.deadlines.expired.tasks.length,1);
  assert.deepEqual(day.commitments.map(c=>[c.registered,c.items.length]),[[true,0],[true,1],[true,0],[false,0]]);
});

test("Minha Central respeita período, pendências anteriores e mudanças no recorte",()=>{
  const source={...data,tickets:[{...ticket,critical:true,lastMovement:asOf,overdue:true}],
    tasks:[{...data.tasks[0],blocked:true}]};
  const day=(filter)=>dailyWork(selectPortfolio(source,filter,1),today,asOf,today+"T11:00:00Z");
  const selected={...f,from:today};
  assert.equal(day(f).deadlines.expired.tickets.length,1);
  assert.equal(day(f).blocked.length,1);
  assert.equal(day(selected).deadlines.expired.tickets.length,0);
  assert.equal(day(selected).blocked.length,0);
  assert.equal(day(selected).updates.length,0);
  assert.equal(day(selected).urgent.length,0);
  assert.equal(day(selected).risks.length,0);
  assert.equal(day({...selected,includePrevious:true}).updates.length,2);
  assert.equal(day({...selected,includePrevious:true}).blocked.length,1);
});

test("Evoluções têm escopo de entrega e ficam fora dos alertas e pendências de SLA",async()=>{
  const {selectionSheet}=await import("../src/pages/implementation/meeting.ts");
  const scope="4º trimestre de 2026";
  const evolution={...task,id:27182,deliveryScope:scope,type:"Evolução",signal:{sla:"2026-12-01T12:00:00Z"}};
  const missing={...task,id:2,type:"Evolucao"};
  const correction={...task,id:3,type:"Correção Clientes"};
  const day=dailyWork({...view,tasks:[evolution,missing,correction]},today,asOf,asOf);
  assert.deepEqual(day.missingSla,[correction]);
  assert.deepEqual(day.evolutions,[evolution,missing]);
  assert.equal(day.deadlines.expired.tasks.length,0);
  assert.equal(dueState(evolution,today,asOf).label,"Por escopo");
  assert.equal(dueState(missing,today,asOf).label,"Sem escopo");
  assert.equal(dueState({...evolution,signal:{promise:today}},today,asOf).todayDue,true);
  assert.match(teamsText([evolution]),/4º trimestre de 2026/);
  assert.doesNotMatch(teamsText([evolution]),/SLA/);
  assert.equal(selectionSheet([evolution]).rows[0].at(-1),scope);
});

test("Minha Central mantém a leitura separada por período, pendências anteriores, consultor e usuário",()=>{
  const key=agendaReadKey(1,f);
  assert.equal(agendaReadKey(1,{...f,includePrevious:false,creator:0}),key);
  for(const change of [{from:today},{to:"2026-12-15"},{includePrevious:true},{creator:2},{person:2},{client:"A"},{scope:"Equipe"},{phase:"production"}]){
    assert.notEqual(agendaReadKey(1,{...f,...change}),key);
  }
  assert.notEqual(agendaReadKey(2,f),key);
});

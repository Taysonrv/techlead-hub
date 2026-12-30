import test from "node:test";
import assert from "node:assert/strict";
import { selectPortfolio, months, results, csv } from "../src/pages/implementation/portfolio.ts";

const filters = { includePrevious:true, from: "2026-11-01", to: "2026-12-17", phase: "implementation", person: 0, client: "", scope: "Carteira" };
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
  assert.equal(results(v.solved).coverage, "1 de 1 no prazo");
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

test("evolução por data de evento separa abertura de solução e conta uma vez a correção compartilhada", async () => {
  const {implementationSeries}=await import("../src/pages/implementation/portfolio.ts");
  const correction={id:31,type:"Correção Clientes",source:"Azure DevOps",created:"2026-10-15",completed:"2026-12-03",state:"Concluído"};
  const scope={...data,tickets:[
    {...base,id:1,created:"2026-11-03",completed:"2026-12-04",sla:"outside",adjustment:"Adequação",taskLinks:[correction]},
    {...base,id:2,created:"2026-11-07",completed:"2026-12-10",sla:"within",adjustment:"Melhoria",taskLinks:[correction]},
    {...base,id:3,created:"2026-12-12",completed:"2026-12-15",sla:"unmeasured",adjustment:"A classificar"},
  ],tasks:[{...base,...correction,linked:[1,2]}, {...base,id:32,created:"2026-11-28",type:"Correção Clientes",state:"Cancelado",linked:[]}]};
  const v=selectPortfolio(scope,filters,1);
  const {daily,points}=implementationSeries(filters.from,filters.to,v);
  assert.equal(daily,false);
  assert.deepEqual(points.map(p=>[p.opened,p.solved,p.corrections,p.completed,p.adaptations,p.improvements,p.sla]),
    [[2,0,1,0,1,1,null],[1,3,0,1,0,0,50]]);
  const short=implementationSeries("2026-12-02","2026-12-04",v);
  assert.equal(short.daily,true);
  assert.deepEqual(short.points.map(p=>[p.completed,p.sla]),[[0,null],[1,null],[0,0]]);
});

test("a notificação abre apenas o ticket ou a tarefa do usuário correto",async()=>{
  const {implementationNotificationPath:path}=await import("../src/utils/notificationPopup.ts");
  assert.equal(path("impl:7:ticket:88:open",7),"/implantacao?ticket=88");
  assert.equal(path("impl:7:task:91:release:1.2.3-rc",7),"/implantacao?task=91");
  assert.equal(path("impl:7:ticket:88:open",8),null);
  assert.equal(path("impl:7:task:91:/admin",7),null);
});

test("bloqueio compartilhado entra no projeto e na lista uma vez, com abertura pelo ticket", async()=>{
  const link = {id:400,source:"Azure DevOps",active:true,blocked:true,state:"Em análise",type:"Evolução",created:"2026-11-22"};
  const tickets = [1,2].map(id=>({...base,id,open:true,taskLinks:[link]}));
  const v = selectPortfolio({...data,tickets,tasks:[]},filters,1);
  assert.equal(v.tasks.length,1);
  assert.equal(v.tasks[0].viaTicket,1);
  assert.deepEqual(v.tasks[0].linked,[1,2]);
  assert.equal(v.summaries[0].pending.length,1);
  assert.ok(v.summaries[0].atRisk);
  const {implementationSeries}=await import("../src/pages/implementation/portfolio.ts");
  const adjusted={...tickets[0],created:"2026-12-02",adjustment:"A classificar"};
  const chart=implementationSeries(filters.from,filters.to,{...v,opened:[adjusted]});
  assert.equal(chart.points[1].unclassified,1);
});

test("saúde, janelas consecutivas e estabilização usam datas de Brasília e permissão de produção",async()=>{
  const {health,defaultRules,weekly,stabilization,taskStage}=await import("../src/pages/implementation/monitoring.ts");
  const project={...data.config.projects[0],forecast:"2026-12-20"};
  assert.equal(health(project,[{open:true}],[],data.today,[],defaultRules).level,"Crítico");
  assert.equal(health(project,[],[],data.today,[],defaultRules).level,"Normal");
  assert.equal(health(project,[{open:true}],[],data.today,[],{...defaultRules,criticalDays:2}).level,"Atenção");
  const delivery={kind:"delivery",client:"CAMP",task:2,version:"1",changes:[{status:"Homologada"}]};
  assert.equal(taskStage({client:"CAMP",id:2,version:"2",state:"Concluído"},[delivery]),"Versão informada");
  assert.equal(taskStage({client:"CAMP",id:2,version:"1",state:"Concluído"},[delivery]),"Homologada");
  assert.deepEqual(weekly([{created:"2026-12-10",completed:"2026-12-17"},{created:"2026-12-11"}],data.today).map(w=>w.balance),[0,1]);
  const incoming={...data,config:{projects:[{...project,live:"2026-12-01"}]},tickets:[0,6,7].map((i)=>({...base,id:i,phase:"production",created:"2026-12-0"+(i+1)}))};
  assert.equal(stabilization(incoming,filters,1,7,selectPortfolio).length,0);
  assert.equal(stabilization({...incoming,production:true},filters,1,7,selectPortfolio)[0].count,2);
});

test("exportação da reunião mantém texto literal e não gera fórmulas",async()=>{
  const {workbook}=await import("../src/pages/implementation/meeting.ts");
  const text=workbook([{name:"Teste",headers:["Cliente","Tickets"],rows:[["=A1&B1<item>",3]]}]);
  assert.match(text,/ss:Type="String">=A1&amp;B1&lt;item&gt;/);
  assert.doesNotMatch(text,/ss:Formula/);
});

test("Criado por filtra a carteira pelo autor, não por responsável ou participante, inclusive nas tarefas",()=>{
  const input={...data,users:[{id:8,name:"Autora"}],tickets:[
    {...base,id:10,created:"2026-12-01",open:true,creators:[8]},
    {...base,id:11,created:"2026-12-01",open:true,creators:[],assigned:[8],participants:[8]}
  ],tasks:[{...base,id:32,linked:[10],active:true},{...base,id:33,linked:[11],active:true}]};
  const view=selectPortfolio(input,{...filters,creator:8},1);
  assert.deepEqual(view.opened.map(t=>t.id),[10]);
  assert.deepEqual(view.tasks.map(t=>t.id),[32]);
  assert.deepEqual(view.backlog.map(t=>t.id),[10]);
});

test("período do Dashboard separa aberturas, soluções e tarefas sem trazer meses fora da seleção",async()=>{
  const {groups,implementationSeries}=await import("../src/pages/implementation/portfolio.ts");
  const {weekly}=await import("../src/pages/implementation/monitoring.ts");
  const input={...data,tickets:[...data.tickets,
    {...base,id:22,created:"2026-12-11",open:true,baseStatus:"Stopped"},
    {...base,id:23,created:"2026-12-12",open:true,development:true,adjustment:"Melhoria"}],
    tasks:[...data.tasks,{...base,id:21,type:"Correção Clientes",state:"Concluído",linked:[2],completed:"2026-12-11"},{...base,id:22,active:true,linked:[22],created:"2026-12-12"}]};
  const period={...filters,from:"2026-12-11",to:"2026-12-11",includePrevious:false};
  const view=selectPortfolio(input,period,1);
  assert.deepEqual(view.tickets.map(t=>t.id),[22]);
  assert.deepEqual(view.solved.map(t=>t.id),[2]);
  assert.deepEqual(view.tasks.map(t=>t.id),[21]);
  assert.equal(view.backlog.filter(groups.Parados).length,1);
  const {points}=implementationSeries(period.from,period.to,view);
  assert.deepEqual(points.map(p=>[p.opened,p.solved]),[[1,1]]);
  assert.deepEqual(weekly(view.matching,period.to,period.from).map(w=>w.opened),[1]);
  const extended=selectPortfolio(input,{...period,includePrevious:true},1);
  assert.deepEqual(extended.tickets.map(t=>t.id),[1,2,22]);
  assert.equal(extended.adjustments.length,0);
  assert.deepEqual(extended.tasks.map(t=>t.id),[10,11,21]);
});

test("Este mês · cada número do gráfico abre exatamente os registros do evento, incluindo soluções de meses anteriores", async () => {
  const {implementationSeries,detailTasks,recordKey} = await import("../src/pages/implementation/portfolio.ts");
  const filter = {...filters,includePrevious:false,from:"2026-12-01",to:"2026-12-21"};
  const link = {id:50,type:"Correção Clientes",source:"Azure DevOps",created:"2026-11-02",completed:"2026-12-21",state:"Concluído"};
  const tickets = Array.from({length:40},(_,i)=>({...base,id:i+1,taskLinks:i<2?[link]:[],
    created:i<2?"2026-11-10":i===39?"2026-12-21":"2026-12-01",
    completed:i<23 ? (i===0?"2026-12-01":"2026-12-21") : null,
    adjustment:i<14?"Adequação":i===14?"A classificar":null,
    sla:i===0?"outside":i<5?"within":i<20?"excluded":"unmeasured"}));
  const scope={...data,tickets,tasks:[]};
  const view=selectPortfolio(scope,filter,1);
  const daily=implementationSeries(filter.from,filter.to,view);
  assert.deepEqual([daily.sets.opened.length,daily.sets.solved.length,daily.sets.measured.length],[38,23,5]);
  assert.deepEqual(daily.points.slice(0,2).map(p=>p.sla),[0,null]);
  assert.deepEqual(daily.records("measured","2026-12-01").map(t=>t.id),[1]);
  assert.equal(daily.records("adaptations").length,12);
  assert.equal(daily.records("improvements").length,0);
  assert.equal(daily.records("unclassified")[0].id,15);
  assert.equal(daily.records("completed").length,1);
  assert.equal(daily.records("corrections").length,0);
  assert.equal(daily.records("completed")[0].viaTicket,1);
  assert.equal(recordKey(detailTasks(scope)[0]),recordKey(daily.records("completed")[0]));
  for(const chart of [daily,implementationSeries("2026-11-01",filter.to,selectPortfolio(scope,{...filters,to:filter.to},1))]){
    for(const point of chart.points)for(const metric of Object.keys(chart.sets)){
      assert.equal(chart.records(metric,point.key).length,point[metric]);
    }
  }
  assert.equal(results(view.solved).timed,0);
  assert.equal(results(view.solved).percent,80);
  assert.equal(results(view.solved.slice(5)).percent,null);
});

test("configurações da Implantação ficam disponíveis para administração, coordenação e liderança", async ()=>{
  const {canConfigureImplementation: allowed} = await import("../src/utils/routineAccess.ts");
  assert.equal(allowed({role:"ADMIN"}),true);
  assert.equal(allowed({role:"COORDENADOR",permissions:["tickets"]}),true);
  assert.equal(allowed({role:"ANALISTA",permissions:["implementation-lead"]}),true);
  for(const role of ["COORDENADOR","ANALISTA"]) {
    assert.equal(allowed({role,permissions:["implementation-consultant"]}),false);
  }
  assert.equal(allowed({role:"ANALISTA",permissions:["implementation-production"]}),false);
  assert.equal(allowed(null),false);
});

test("status finais prevalecem sobre bloqueios antigos e a produção não tem previsão vencida", async () => {
  const {health,defaultRules,taskStage}=await import("../src/pages/implementation/monitoring.ts");
  const task={...data.tasks[0],state:"4 - Cancelada",blocked:true,active:false};
  assert.equal(taskStage(task,[]),"Cancelada");
  assert.equal(taskStage({...task,state:"Concluída"},[]),"Aguardando versão");
  assert.equal(taskStage({...task,state:"Unresolved",blocked:false,active:true},[]),"Desenvolvimento");
  const project={...data.config.projects[0],live:"2026-12-02"};
  const snapshot=health(project,[{open:false,critical:true,overdue:true}],[task],data.today,[],defaultRules);
  assert.equal(snapshot.level,"Produção");
  assert.deepEqual(snapshot.reasons,[]);
});

test("a planilha lateral mantém só os registros selecionados e não repete versões",async()=>{
  const {selectionSheet,workbook}=await import("../src/pages/implementation/meeting.ts");
  const sheet=selectionSheet([{...data.tickets[0],subject:"=A1 & B1",taskLinks:[{id:10,version:"1.2"},{id:11,version:"1.2"}]}]);
  assert.equal(sheet.rows.length,1);
  assert.deepEqual(sheet.rows[0].slice(-2),["10, 11","1.2"]);
  assert.match(workbook([sheet]),/String">=A1 &amp; B1/);
  assert.equal(selectionSheet([data.tasks[0]]).rows[0][10],"1");
});

test("a busca da lateral e a exportação combinam a mesma seleção de status, equipe e vínculo",async()=>{
  const {drilldownRows}=await import("../src/utils/drilldownRows.ts");
  const {matchesRecord}=await import("../src/pages/implementation/portfolio.ts");
  const rows=[true,false].map((open,i)=>({...base,id:i,open,squad:"Implantação",taskLinks:[],subject:"Consulta"}));
  assert.deepEqual(drilldownRows(rows,{status:"open",query:"implantacao"},r=>r.open,matchesRecord),[rows[0]]);
  assert.deepEqual(drilldownRows(rows,{status:"closed",query:"consulta"},r=>r.open,matchesRecord),[rows[1]]);
  assert.ok(matchesRecord({...data.tasks[0],linked:[912345]},"#912345"));
});

test("Clientes e Relatórios iniciam em Implantação para a líder e respeitam a opção de produção",async()=>{
  const {analysisPortfolio,canConfigureImplementation}=await import("../src/utils/routineAccess.ts");
  const lead={role:"ANALISTA",permissions:["implementation-lead"]};
  assert.equal(analysisPortfolio(lead,null).phase,"implementation");
  assert.equal(analysisPortfolio(lead,"producao").endpoint,"/implementation/analytics/implementation");
  const both={...lead,permissions:[...lead.permissions,"implementation-production"]};
  assert.equal(analysisPortfolio(both,null).phase,"implementation");
  assert.equal(analysisPortfolio(both,"producao").endpoint,"/implementation/analytics/production");
  assert.equal(analysisPortfolio({role:"ADMIN"},null).endpoint,"");
  assert.equal(analysisPortfolio({role:"COORDENADOR"},"implantacao").endpoint,"/implementation/analytics/implementation");
  assert.equal(canConfigureImplementation({role:"COORDENADOR",permissions:["implementation-consultant"]}),false);
});

test("ano inteiro preserva aberturas resolvidas e separa SIAGRI sem vínculo por consultor e período",async()=>{
  const {pendingByConsultant}=await import("../src/pages/implementation/portfolio.ts");
  const year={...filters,from:"2026-01-01",to:"2026-12-31",includePrevious:false};
  const input={...data,tickets:[
    {...base,id:1,created:"2026-01-01",completed:"2026-01-02",creators:[1],open:false},
    {...base,id:2,created:"2026-12-31",creators:[1],open:true},
    {...base,id:3,created:"2026-05-05",creators:[],assigned:[1],open:true}
  ],pendingSIAGRI:[{id:4,author:1,date:"2026-04-11"},{id:5,author:2,date:"2026-07-11"},{id:6,author:1,date:"2025-12-31"}]};
  const scope={...year,creator:1};
  assert.deepEqual(selectPortfolio(input,scope,1).opened.map(row=>row.id),[1,2]);
  assert.deepEqual([...pendingByConsultant(input,scope)],[[1,[4]]]);
  assert.equal(pendingByConsultant(input,{...year,client:"CAMP"}).size,0);
  assert.equal(pendingByConsultant(input,{...year,phase:"production"}).size,0);
});

test("painel retorna ao ticket ou à tarefa já aberta sem criar ciclos entre vínculos", async () => {
  const {followLink,recordKey} = await import("../src/pages/implementation/portfolio.ts");
  const ticket = {...base, id:11,subject:"Teste"};
  const task = {...base,id:11,title:"Tarefa"};
  const other = {...ticket,id:12};
  const first = [recordKey(ticket)];
  const pair = followLink(first, task);
  assert.deepEqual(pair,[recordKey(ticket),recordKey(task)]);
  assert.deepEqual(followLink(pair,ticket),first);
  const nested = followLink(pair,other);
  assert.deepEqual(nested.slice(0,-1),pair);
  assert.deepEqual(followLink(nested,task),pair);
  assert.equal(followLink(pair,{...ticket,phase:"production"}).length,3);
  assert.equal(followLink(pair,{...ticket,client:"Outro"}).length,3);
});

test("SLA da prévia usa horário de Brasília e não marca tarefas inativas como vencidas", async () => {
  const {taskDeadline} = await import("../src/pages/implementation/taskDates.ts");
  const now = new Date("2027-01-01T01:00:00Z");
  assert.equal(taskDeadline("2027-01-01T00:30:00Z",true,now).risk,"Vencido");
  assert.equal(taskDeadline("2027-01-01T00:30:00Z",false,now).risk,null);
  assert.equal(taskDeadline("2027-01-01T02:00:00Z",true,now).risk,"Vence hoje");
  assert.equal(taskDeadline("2027-01-01T04:00:00Z",true,now).risk,"Até 2 dias");
  assert.equal(taskDeadline("2027-01-04T04:00:00Z",true,now).risk,"No prazo");
  assert.deepEqual(taskDeadline(null,true,now),{time:"Não informado",risk:null});
});

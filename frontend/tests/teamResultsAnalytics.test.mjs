import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
process.env.TZ='America/Sao_Paulo';
const code=name=>ts.transpileModule(readFileSync(new URL('../src/utils/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=js=>'data:text/javascript,'+encodeURIComponent(js);
const source=code('teamResultsAnalytics').replace("'./workspaceTools'",JSON.stringify(url(code('workspaceTools')))).replace("'./operationalMetrics'",JSON.stringify(url(code('operationalMetrics')))).replace('"./operationalMetrics"',JSON.stringify(url(code('operationalMetrics')))).replace("'./timestampSla'",JSON.stringify(url(code('timestampSla')))).replace('"./timestampSla"',JSON.stringify(url(code('timestampSla'))));
const {buildTeamResults,buildTeamTimeline,localDateKey,teamPeriodRange,teamAttention,ownerBreakdown}=await import(url(source));
const start=new Date('2026-11-01T00:00:00-03:00'),end=new Date('2026-11-13T23:59:59.999-03:00');
const row=(id,extra={})=>({id,movideskId:id,createdDate:'2026-11-03T12:00:00-03:00',ticketType:2,isWithSimer:true,baseStatus:'InAttendance',owner:'Analista '+id,...extra});
test('timeline reconcilia entradas e resoluções antigas e preserva limites locais',()=>{
 const rows=[row(1),row(2,{createdDate:'2026-10-01T12:00:00-03:00',resolvedDate:'2026-11-05T12:00:00-03:00'}),row(3,{createdDate:'2026-11-13T23:30:00-03:00'})];
 const a=buildTeamResults(rows,start,end);assert.equal(a.opened.length,2);assert.equal(a.resolved.length,1);
 assert.equal(a.chart.reduce((s,r)=>s+r.abertos,0),2);assert.equal(a.chart.reduce((s,r)=>s+r.resolvidos,0),1);
 assert.equal(a.chart.at(-1).date,'2026-11-13');assert.equal(localDateKey(new Date('2026-11-13T23:30:00-03:00')),'2026-11-13');
});
test('mais de 370 dias não corta eventos no final e agrupa por mês',()=>{
 const first=new Date('2023-01-15T00:00:00-03:00'),last=new Date('2026-11-13T23:59:59.999-03:00');
 const a=buildTeamTimeline([row(1,{createdDate:'2026-11-13T12:00:00-03:00'})],[],first,last);
 assert.equal(a.grain,'month');assert.equal(a.buckets.at(-1).abertos,1);assert.equal(a.buckets.at(-1).end.getTime(),last.getTime());
});
test('ranking mantém responsáveis com backlog e sem resoluções, inclusive após os 15 primeiros',()=>{
 const rows=Array.from({length:20},(_,i)=>row(i,{resolvedDate:i<15?'2026-11-05T12:00:00-03:00':null}));
 const a=buildTeamResults(rows,start,end);assert.equal(a.team.length,20);assert.equal(a.team.find(r=>r.name==='Analista 19').backlog,1);
});
test('CSAT usa resposta da pesquisa, somente público e nota válida',()=>{
 const rows=[row(1,{createdDate:'2026-09-01T00:00:00-03:00',satisfactionDate:'2026-11-06T00:00:00-03:00',satisfactionScore:5}),row(2,{satisfactionScore:4,closedDate:'2026-11-06T00:00:00-03:00'}),row(3,{ticketType:1,satisfactionScore:5,satisfactionDate:'2026-11-06T00:00:00-03:00'}),row(4,{satisfactionScore:7,satisfactionDate:'2026-11-06T00:00:00-03:00'})];
 const a=buildTeamResults(rows,start,end);assert.equal(a.satisfaction.length,1);assert.equal(a.good,1);
});
test('fechamentos cancelados não entram e comparação tem duração equivalente',()=>{
 const a=buildTeamResults([row(1,{closedDate:'2026-11-05T00:00:00-03:00',baseStatus:'Canceled'}),row(2,{resolvedDate:'2026-11-05T00:00:00-03:00',closedDate:'2026-12-01T00:00:00-03:00',baseStatus:'Closed'})],start,end);
 assert.equal(a.closed.length,1);assert.equal(a.comparison.previousEnd.getTime()-a.comparison.previousStart.getTime(),end.getTime()-start.getTime());
});

test('duas pesquisas de um atendimento geram dois votos e uma única evidência',()=>{
 const result=buildTeamResults([row(1,{createdDate:'2026-09-02',surveyResponses:[
  {value:5,responseDate:'2026-11-05'},{value:2,responseDate:'2026-11-06'},{value:1,responseDate:'2026-10-25'}
 ]})],start,end);
 assert.equal(result.good,1);assert.equal(result.satisfactionCount,2);assert.equal(result.satisfaction.length,1);
});

const reference = new Date('2026-12-22T14:00:00Z');
const bounds = (preset, when = reference) => teamPeriodRange(preset, '', '', when);
test('terça compara segunda e terça anteriores, sem incluir o fim de semana', () => {
 const {start, end} = bounds('week');
 assert.equal(start.toISOString(),'2026-12-21T03:00:00.000Z');
 assert.equal(end.toISOString(),'2026-12-23T02:59:59.999Z');
 const rows = ['2026-12-14T03:00:00Z','2026-12-16T02:59:59Z','2026-12-16T03:00:00Z','2026-12-19T14:00:00Z','2026-12-21T04:00:00Z']
   .map((createdDate, id) => row(id,{createdDate}));
 const r = buildTeamResults(rows,start,end,'week');
 assert.deepEqual(r.previous.entries.map(t => t.id),[0,1]);
 assert.equal(r.comparison.opened,2);
 assert.equal(r.opened.length,1);
 assert.equal(r.pendingOpened.length,1);
 assert.equal(r.backlog.length,5);
});
test('semana passada fecha domingo em Brasília e respeita virada de ano', () => {
 const {start, end} = bounds('lastWeek', new Date('2027-01-04T04:00:00Z'));
 assert.equal(localDateKey(start),'2026-12-28');
 assert.equal(end.toISOString(),'2027-01-04T02:59:59.999Z');
 assert.equal(localDateKey(bounds('week', new Date('2027-01-04T02:59:59Z')).start), '2026-12-28');
});
test('mês fechado compara com mês civil completo, inclusive ano bissexto', () => {
 const {start,end} = bounds('lastMonth',new Date('2024-04-30T16:00:00Z'));
 const {comparison} = buildTeamResults([],start,end,'lastMonth');
 assert.equal(localDateKey(start),'2024-03-01');
 assert.equal(localDateKey(end),'2024-03-31');
 assert.equal(localDateKey(comparison.previousStart),'2024-02-01');
 assert.equal(localDateKey(comparison.previousEnd),'2024-02-29');
});
test('datas ausentes, impossíveis, invertidas e futuras não viram um relatório parcial', () => {
 for (const [a,b] of [['',''],['2026-02-29','2026-03-01'],['2026-12-21','2026-12-01'],['2026-12-22','2026-12-23']])
   assert.equal(teamPeriodRange('custom',a,b,reference),null);
 const d=teamPeriodRange('custom','2026-12-22','2026-12-22',reference);
 assert.deepEqual(d,bounds('day'));
});
test('prioridades excluem pausas do vencimento, cancelados, fechados e prazos inconsistentes', () => {
 const base = {dueDate:'2026-11-10',slaPaused:false};
 const a=teamAttention([row(1,{...base,urgency:'Crítica',owner:' ',baseStatus:'Stopped'}),
  row(2,{...base,slaPaused:true}),row(3,{...base,baseStatus:'Closed'}),row(4,{...base,status:'Cancelado'}),
  row(5,{...base,dueDate:'2026-10-01'}),row(6,{...base,slaPaused:null}),row(7,{...base,slaSolutionDueDate:'2027-01-01'})],reference);
 assert.deepEqual(a.unique.map(t=>t.id),[1]);
 for(const group of [a.critical,a.overdue,a.unassigned,a.stopped])assert.equal(group.length,1);
});
test('responsáveis sem atividade saem da lista, chamados privados e fora da regra não entram no SLA', () => {
 const a=buildTeamResults([row(1,{ticketType:1}),row(2,{createdDate:'2025-12-01',baseStatus:'Closed'}),
   row(3,{baseStatus:'Closed',category:'Adequação',resolvedDate:'2026-11-04'})],start,end);
 assert.deepEqual(a.team.map(t=>t.name),['Analista 3']);
 assert.equal(a.responseSla.unmeasured,1);
 assert.equal(a.solutionSla.unmeasured,0);
 assert.equal(a.solutionSla.percentage,null);
});

test('alertas respeitam a data do SLA ativo e não atribuem prazo de solução a evoluções',()=>{
 const late={dueDate:'2026-11-08T12:00:00-03:00',slaPaused:false};
 const {overdue}=teamAttention([row(1,late), row(2,{...late,category:'Evolução'}),
   row(3,{...late,slaSolutionDueDate:'2026-11-14T12:00:00-03:00'})],end);
 assert.deepEqual(overdue.map(t=>t.id),[1]);
});
test('o detalhe do CSAT separa faixas e mantém um ticket por grupo, inclusive com várias notas',()=>{
 const responseDate='2026-11-08T12:00:00-03:00';
 const {csat}=buildTeamResults([row(1,{surveyResponses:[5,4,2].map(value=>({value,responseDate}))}),
   row(2,{satisfactionScore:3,satisfactionDate:responseDate}),row(3,{satisfactionScore:5,satisfactionDate:'2026-10-04'})],start,end);
 assert.equal(csat.measured,4);
 assert.equal(csat.positive,2);
 assert.deepEqual(csat.positiveTickets.map(t=>t.id),[1]);
 assert.deepEqual(csat.otherTickets.map(t=>t.id),[1,2]);
 assert.deepEqual(csat.tickets.map(t=>t.id),[1,2]);
});

test('barras por responsável usam a mesma escala e detalham os tickets da seleção',()=>{
 const tickets=[row(1,{owner:'Ana'}),row(2,{owner:'Ana'}),row(3,{owner:'Ana'}),row(4,{owner:'Bia'}),row(5,{owner:null})];
 const metrics=[{name:'Abertos',tickets},{name:'Resolvidos',tickets:[tickets[3]]}];
 const all=ownerBreakdown(metrics,[],[],'Resolvidos');
 assert.equal(all.peak,3);
 assert.deepEqual(all.owners,['Bia','Ana','Sem responsável']);
 assert.deepEqual(all.visible[0].byOwner.get('Ana').map(t=>t.id),[1,2,3]);
 const pair=ownerBreakdown(metrics,['Bia','Ana'],['Abertos'],'Resolvidos');
 assert.deepEqual(pair.columns.map(c=>c.total),[4,1]);
 assert.equal(pair.peak,1);
 assert.equal(pair.visible.length,1);
 assert.deepEqual(pair.owners,['Bia','Ana']);
 assert.deepEqual(pair.visible[0].byOwner.get('Bia'),[tickets[3]]);
 assert.equal(ownerBreakdown(metrics,[],['Abertos','Resolvidos'],'Resolvidos').visible.length,0);
});
test('a operação usa a janela de comparação do painel, inclusive após um mês mais curto',()=>{
 const ref=new Date('2026-12-31T12:00:00-03:00');
 const current=teamPeriodRange('month','','',ref);
 const previous=teamPeriodRange('lastMonth','','',ref);
 const tickets=[row(1),row(2,{createdDate:'2026-10-31T18:00:00-03:00'})];
 const results=buildTeamResults(tickets,current.start,current.end,previous);
 assert.equal(results.comparison.opened,1);
 assert.equal(localDateKey(results.comparison.previousStart),'2026-11-01');
 assert.equal(buildTeamResults(tickets,current.start,current.end,null).comparison.available,false);
});

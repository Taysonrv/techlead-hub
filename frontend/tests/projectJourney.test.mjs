import assert from "node:assert/strict";
import { test } from "node:test";
import { projectJourney, journeyStats } from "../src/pages/implementation/journey.ts";
import { health, defaultRules } from "../src/pages/implementation/monitoring.ts";
const today="2026-12-23";
test("o cronograma legado não inventa conclusões nem usa a previsão como virada",()=>{
  const project={live:"",forecast:"2026-12-23"};
  const {steps}=projectJourney(project);
  assert.equal(steps.length,11);
  assert.equal(journeyStats(steps,today).completed,0);
  assert.equal(journeyStats(steps,today).late.length,0);
  assert.equal(journeyStats(steps,today).next.phase,"Go-live");
});
test("bloqueios e atrasos das fases aparecem em riscos mesmo sem tickets",()=>{
  const p={live:"",forecast:"",client:"A"};
  p.journey=projectJourney(p);
  const phase=p.journey.steps[1];
  phase.due="2026-12-22";
  const status=()=>health(p,[],[],today,[],defaultRules);
  assert.equal(status().level,"Atenção");
  phase.status="Bloqueada";
  assert.equal(status().level,"Crítico");
  phase.done=today;phase.status="Concluída";
  assert.deepEqual(status().reasons,[]);
});
test("após a virada o acompanhamento prioriza a estabilização e mantém as lacunas do histórico",()=>{
  const p={live:today,forecast:"",client:"A"};
  p.journey=projectJourney(p);
  p.journey.steps[1].due="2026-12-20";
  assert.equal(journeyStats(p.journey.steps,today,true).next.phase,"Pós-go-live");
  assert.equal(health(p,[],[],today,[],defaultRules).level,"Produção");
  p.journey.steps[9].status="Bloqueada";
  assert.equal(health(p,[],[],today,[],defaultRules).level,"Crítico");
});

test("relatório da reunião inclui as datas das fases sem exportar dados contratuais ou de contato",async()=>{
  const {meetingSheets}=await import("../src/pages/implementation/meeting.ts");
  const p={client:"A",notes:"",blocker:"",live:"",forecast:""};
  p.journey={...projectJourney(p),email:"privado@example.org",contract:"documento-restrito"};
  const view={tasks:[],opened:[],solved:[],backlog:[],tickets:[]};
  const report={selected:[],weekly:[],projects:[{p,level:"Normal",rows:[],blocked:0,reasons:[]}]};
  const sheets=meetingSheets({today,users:[],asOf:today},{from:today,to:today},view,report);
  assert.equal(sheets.find(s=>s.name==="Cronograma").rows.length,11);
  assert.doesNotMatch(JSON.stringify(sheets),/privado@example.org|documento-restrito/);
});

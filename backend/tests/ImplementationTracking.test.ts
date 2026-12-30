import test from "node:test";
import assert from "node:assert/strict";
import { matchCustomer } from "../src/domain/ImplementationMatching";
import { resolveSimerClient } from "../src/domain/OperationalScope";
import { changes, deadlineRisk, linkedDeadlines, validDeadline } from "../src/services/ImplementationTracking";
import { canAccessRoutine } from "../src/middlewares/roleMiddleware";
import { CalendarWeatherService } from "../src/services/CalendarWeatherService";
import { systemConfigurationService } from "../src/services/SystemConfigurationService";

test("SIAGRI reconhece palavras completas e rejeita conflitos entre título e descrição",()=>{
  assert.equal(matchCustomer("Encerramento da campanha",null).client,null);
  assert.equal(matchCustomer("CAMP · Fiscal","<b>Camp</b>").client,resolveSimerClient("CAMP"));
  assert.equal(matchCustomer("Erro","Cliente <p>Copermutum</p>").client,"COOPERMUTUM");
  assert.deepEqual(matchCustomer("COAP","Solicitação para a COMAG"),{client:null,ambiguous:true});
  assert.equal(matchCustomer("Retorno",null).ambiguous,false);
});

test("datas civis válidas, antecipações e riscos no fuso da operação",()=>{
  assert.equal(validDeadline("2028-02-29"),true);
  assert.equal(validDeadline("2026-02-29"),false);
  assert.equal(validDeadline(null),true);
  assert.equal(validDeadline("2026-12-12T00:00:00Z"),false);
  const now=new Date("2027-01-01T01:00:00Z");
  assert.equal(deadlineRisk("2026-12-30",now),"overdue");
  assert.equal(deadlineRisk("2026-12-31",now,new Date(+now-1000)),"overdue");
  assert.equal(deadlineRisk("2026-12-31",now),"today");
  assert.equal(deadlineRisk("2027-01-02",now),"soon");
  assert.equal(deadlineRisk("2027-01-03",now),"safe");
});

test("seguimento agrupa alterações e não repete revisões",()=>{
  const a={interaction:null,status:"Ativa",owner:"Dev",priority:"",requested:false,promise:"2026-12-31",agreed:null,version:null,movement:"1",sla:null};
  assert.deepEqual(changes(a,{...a}),[]);
  assert.deepEqual(changes(a,{...a,interaction:"2026-12-28T12:00:00Z"}),["Nova interação no atendimento"]);
  assert.equal(changes(a,{...a,movement:"2"}).length,1);
  const labels=changes(a,{...a,requested:true,promise:"2026-12-27",movement:"3",status:"Cancelada"});
  assert.deepEqual(labels,["Status · Cancelada","Prioridade alterada","Promessa · 27/12/2026"]);
});

test("permissões antigas de um analista não abrem rotinas de gestão",()=>{
  const permissions=["dashboard","coordination","technical-leadership","management"];
  for(const permission of permissions.slice(1))assert.equal(canAccessRoutine({role:"ANALISTA",permissions},permission),false);
  assert.equal(canAccessRoutine({role:"COORDENADOR",permissions:null},"management"),true);
  assert.equal(canAccessRoutine({role:"ANALISTA",permissions:[]},"knowledge"),true);
});

test("previsão sem chave usa a UF, agrupa turnos do INMET e não inventa probabilidade de chuva",async t=>{
  const service=new CalendarWeatherService();
  t.mock.method(service,"getLocation",async()=>"Rio Verde, GO");
  t.mock.method(systemConfigurationService,"getWeatherApiKey",async()=>null);
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    calls.push(String(url));
    return Response.json(calls.length===1?[{"municipio-id":5218805,"municipio-nome":"Rio Verde","UF-sigla":"GO"}]:
      {"5218805":{"28/12/2026":{manha:{temp_min:18,temp_max:26,resumo:"Nublado"},tarde:{temp_min:21,temp_max:30,resumo:"Sol"}},
        "29/12/2026":{temp_min:20,temp_max:28,resumo:"Nublado"}}});
  });
  const result=await service.getForecast(1);
  assert.equal(result.configured,true);
  assert.equal(result.days.length,2);
  assert.equal(result.days[0]?.maxC,30);
  assert.equal(result.days[0]?.chanceOfRain,null);
  await service.getForecast(1);
  assert.equal(calls.length,2);
  assert.match(calls[1]!,/inmet.gov.br\/previsao\/5218805$/);
});

test("prévia de prazos deduplica vínculos e usa cliente e fase do ticket sem expor revisões",()=>{
  const ticket = {kind:"ticket" as const,id:42,client:"CAMP",phase:"implementation",taskIds:[12,12,13]};
  const sla = new Date("2026-12-29T13:00:00Z");
  const preview = linkedDeadlines(ticket,target=>{
    assert.deepEqual(target,{kind:"task",id:target.id,client:"CAMP",phase:"implementation"});
    return target.id===12 ? {sla,commitment:{promise:"2026-12-28",agreed:null,requested:true,revision:"abc"}} : undefined;
  });
  assert.deepEqual(preview,[{id:12,sla,promise:"2026-12-28",agreed:null,requested:true}]);
});

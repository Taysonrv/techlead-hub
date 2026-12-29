import { mapAzureWorkItem } from "../src/services/AzureWorkItemMapper";
import assert from "node:assert/strict";
import test from "node:test";
import { deliveryScope, taskTiming, withDeliveryScope } from "../src/domain/AzureDelivery";
import { linkedDeadlines, changes } from "../src/services/ImplementationTracking";

const task = { id:27182, workItemType:"Evolução", iterationPath:"simer\\2026\\4º Trimestre 2026", slaLimit:new Date("2026-10-20T12:00:00Z") };
test("evolução usa o escopo da Iteration, inclusive quando há um limite legado",()=>{
  const forecast = "4º trimestre de 2026";
  assert.deepEqual(taskTiming(task),{deliveryScope:forecast,sla:null});
  assert.deepEqual(withDeliveryScope(task),{...task,deliveryScope:forecast,slaLimit:null});
  assert.equal(deliveryScope({...task,workItemType:"EVOLUCAO",iterationPath:"simer/2026/4° Trimestre"}),forecast);
  assert.equal(deliveryScope({...task,iterationPath:"simer/2027/Sprint Fiscal"}),"Sprint Fiscal · 2027");
  for(const iterationPath of [null,"","simer","simer/Backlog"]) {
    assert.equal(deliveryScope({...task,iterationPath}),"Sem escopo definido");
  }
  for(const workItemType of ["Correção Clientes","APOIO"]) {
    assert.deepEqual(taskTiming({...task,workItemType}),{sla:task.slaLimit});
    assert.deepEqual(taskTiming({workItemType}),{sla:null});
  }
});
test("ticket vinculado mostra escopo e preserva as datas negociadas",()=>{
  const ticket = {kind:"ticket" as const,id:123,client:"CAMP",phase:"implementation",taskIds:[27182,27182]};
  const dates={promise:"2026-12-30",agreed:"2027-01-05",requested:true};
  const timing=taskTiming(task);
  const result=linkedDeadlines(ticket,()=>({...timing,commitment:{...dates,revision:null}}));
  assert.deepEqual(result,[{id:27182,...timing,...dates}]);
  const snapshot={...dates,priority:"",status:"Ativa",owner:null,sla:null,version:null,movement:"",interaction:null};
  assert.deepEqual(changes({...snapshot,deliveryScope:"4º trimestre de 2026"},{...snapshot,deliveryScope:"1º trimestre de 2027"}),["Previsão de entrega · 1º trimestre de 2027"]);
});

test("sincronização preserva a Iteration e aplica o limite do Azure somente a tipos com SLA",()=>{
  const map = (type:string) => mapAzureWorkItem({id:27182, fields:{
    "System.WorkItemType":type, "System.IterationPath":task.iterationPath, "Custom.LimiteSLA":task.slaLimit.toISOString(),
  }});
  const evolution=map("Evolução");
  assert.equal(evolution.iterationPath,task.iterationPath);
  assert.equal(evolution.slaLimit,null);
  assert.deepEqual(map("Correção Clientes").slaLimit,task.slaLimit);
});

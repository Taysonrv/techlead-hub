import { taskTiming } from "../domain/AzureDelivery";
import { randomUUID } from "node:crypto";
import { prisma } from "../database/prisma";
import { canBrowseImplementation, reject, scoped, visiblePortfolio, type Access } from "../domain/Implementation";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { portfolioData, readPortfolio } from "./ImplementationService";
import { saveOperation } from "./ImplementationStorage";
import type { AppNotification } from "./NotificationService";

import { identifier, deadlineKey, contactKey, contactLog, contactEntry, type Target } from "./ImplementationOperations";
type Commitment = { requested:boolean; promise:string|null; agreed:string|null; revision:string|null };
type RecordState = Target & {
  taskIds?: number[];
  active:boolean; status:string|null; owner:string|null; priority:string; movement:string;
  interaction?:string|null; deliveryScope?:string; sla:Date|null; version:string|null; commitment:Commitment;
};
const empty:Commitment = {requested:false,promise:null,agreed:null,revision:null};
const prefix = (user:Access) => "implementation.follow."+user.userId+".";
const path = (t:Target)=>"/implantacao?cliente="+encodeURIComponent(t.client)+"&fase="+t.phase+"&"+t.kind+"="+t.id;

async function records(user:Access) {
  if (!canBrowseImplementation(user) && !scoped(user)) reject("Sem acesso à Central.",403);
  const {config} = await readPortfolio();
  const {view,items,rows} = await portfolioData(user,visiblePortfolio(config,user),config.roster,false,true);
  const map = new Map<string,RecordState>();
  function add(r:RecordState){
    const key = identifier(r);
    if(!map.has(key)) map.set(key,r);
  }
  const lastActions = new Map(rows.map(r=>[r.movideskId,r.lastActionDate]));
  const azure = new Map(items.map(item=>[item.id,item]));
  function addTask(task:{id:number;type:string|null;active:boolean;state:string|null;owner:string|null;version:string|null},
    {client,phase}:{client:string;phase:string},linked=true) {
    // Só consultar os dados do Azure após validar o vínculo do projeto.
    const item = linked ? azure.get(task.id) : undefined;
    add({kind:"task",id:task.id,client,phase,active:task.active,status:task.state,owner:task.owner,
      priority:JSON.stringify([item?.prioritized,item?.criticality]),movement:JSON.stringify([item?.revision,item?.azureChangedAt]),
      ...taskTiming(item??{workItemType:task.type}),version:task.version,commitment:empty});
  }
  for(const task of view.tasks) addTask(task,task);
  for(const t of view.tickets){
    add({kind:"ticket",taskIds:t.taskLinks.map(link=>link.id),id:t.id,client:t.client,phase:t.phase,active:t.open,status:t.status,owner:t.owner,
      interaction:lastActions.get(t.id)?.toISOString()??null,priority:t.urgency ?? "",movement:t.lastMovement.toISOString(),sla:t.paused?null:t.due,
      version:JSON.stringify(t.taskLinks.map(l=>[l.id,l.state,l.version]).sort()),commitment:empty});
    for(const link of t.taskLinks) addTask(link,t,link.source==="Azure DevOps");
  }
  const keys = [...map.values()].filter(r=>r.kind==="task").map(deadlineKey);
  const saved = keys.length ? await prisma.systemSetting.findMany({where:{key:{in:keys}},select:{key:true,value:true}}) : [];
  const raw = new Map(saved.map(row=>[row.key,row.value]));
  for(const record of map.values()){
    const value = raw.get(deadlineKey(record));
    if(value) record.commitment = JSON.parse(value);
  }
  return {map,raw};
}

export function validDeadline(day:unknown) {
  if(day===null) return true;
  if(typeof day!=="string" || !/^20\d\d-\d\d-\d\d$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===day;
}
// Reutiliza apenas os vínculos autorizados no mesmo projeto e fase, sem buscar cada tarefa novamente.
export function linkedDeadlines(ticket: Target & {taskIds?: number[]}, find: (target:Target)=>Pick<RecordState,"sla"|"commitment"|"deliveryScope"> | undefined) {
  return [...new Set(ticket.taskIds)].flatMap(id=>{
    const task = find({kind:"task",id,client:ticket.client,phase:ticket.phase});
    if (!task) return [];
    const {requested,promise,agreed} = task.commitment;
    return [{id,sla:task.sla,requested,promise,agreed,...(task.deliveryScope?{deliveryScope:task.deliveryScope}:{})}];
  });
}

export async function tracking(user:Access,input:Target,action:"read"|"save"|"follow"|"contact"){
  if(!input || !Number.isSafeInteger(Number(input.id)) || Number(input.id)<=0 || typeof input.client!=="string" ||
    typeof input.phase!=="string" || !["ticket","task"].includes(input.kind)) reject("Registro inválido.");
  const key = identifier({...input,id:Number(input.id)});
  const followKey = prefix(user)+key;
  const body = input as Target & Commitment & {following:boolean};
  if(action==="follow" && body.following===false){
    if(!scoped(user) && !canBrowseImplementation(user)) reject("Acesso negado.",403);
    await prisma.systemSetting.deleteMany({where:{key:followKey}});
    return {following:false};
  }
  const {map,raw} = await records(user);
  const r = map.get(key);
  if(!r) return reject("Registro fora da carteira.",404);
  const manage = r.kind==="task" && (user.role==="ADMIN" || (!!user.permissions?.includes("implementation-lead") && !user.permissions.includes("implementation-consultant")));
  const logKey=contactKey(r);
  const previous=manage ? (await prisma.systemSetting.findUnique({where:{key:logKey},select:{value:true}}))?.value : null;
  let log=contactLog(previous);
  if(action==="contact"){
    if(!manage)return reject("Somente a liderança pode registrar cobranças de tarefas.",403);
    const request=input as Target & {entry:Record<string,unknown>;contactRevision:string|null};
    if(request.contactRevision!==log.revision) return reject("O histórico mudou. Atualize antes de registrar.",409);
    const entry=contactEntry(request.entry??{},user.userId,new Date());
    log={revision:randomUUID(),entries:[...log.entries,entry]};
    await saveOperation(user,logKey,"IMPLEMENTATION_CONTACT",{...log,id:r.id,client:r.client,phase:r.phase},previous??null,
      {id:r.id,client:r.client,phase:r.phase,entry});
  }
  if(action==="save"){
    if(!manage) reject("Somente a liderança pode alterar os prazos.",403);
    if(typeof body.requested!=="boolean" || !validDeadline(body.promise) || !validDeadline(body.agreed)) reject("Confira as datas e a prioridade.");
    if(body.revision!==r.commitment.revision) reject("Prazos alterados. Reabra a tarefa.",409);
    const next = {requested:body.requested, promise:body.promise, agreed:body.agreed, revision:randomUUID()};
    await saveOperation(user,deadlineKey(r),"IMPLEMENTATION_TASK_DATES",
      {...next,id:r.id,client:r.client,phase:r.phase},raw.get(deadlineKey(r))??null);
    r.commitment = next;
  }
  if(action==="follow"){
    if(body.following!==true) reject("Informe se deseja acompanhar.");
    await prisma.systemSetting.upsert({where:{key:followKey},update:{},
      create:{key:followKey,encrypted:false,updatedById:user.userId,value:JSON.stringify({snapshot:snapshot(r),events:[]})}});
  }
  const following = !!await prisma.systemSetting.findUnique({where:{key:followKey},select:{key:true}});
  return {following,commitment:r.commitment,sla:r.sla,deliveryScope:r.deliveryScope,...(manage?{log}:{}),
    ...(r.kind==="ticket" ? {linkedTasks:linkedDeadlines(r, target=>map.get(identifier(target)))} : {})};
}

export function deadlineRisk(date:string,now:Date,instant?:Date):keyof typeof riskLabels {
  const today = coordinationDayKey(now);
  const days = (Date.parse(date)-Date.parse(today))/86400000;
  if(days<0 || (instant && instant<now)) return "overdue";
  return days===0?"today":days<=2?"soon":"safe";
}
const riskLabels = {safe:"Dentro do prazo", soon:"Vence em até 2 dias",today:"Vence hoje",overdue:"Vencido"};
function deadlines(r:RecordState,now:Date){
  if(!r.active)return [];
  const sla = r.sla && coordinationDayKey(r.sla);
  const values = [
    {field:"sla",label:"SLA",day:sla},
    {field:"promise",label:"Data de promessa",day:r.commitment.promise},
    {field:"agreed",label:"Prazo combinado",day:r.commitment.agreed},
  ];
  return values.flatMap(({field,label,day})=>{
    if(!day) return [];
    const risk = deadlineRisk(day,now,field==="sla"?r.sla??undefined:undefined);
    return [{field,label,day,risk}];
  });
}
export async function deliveryCalendar(user:Access,start:Date,end:Date) {
  if(!scoped(user) && !canBrowseImplementation(user))return [];
  const {map} = await records(user);
  const now = new Date();
  return [...map.values()].filter(r=>r.kind==="task").flatMap(r=>deadlines(r,now).flatMap(({field,label,day,risk})=>{
    const date = new Date(day+"T12:00:00-03:00");
    if(date<start || date>=end) return [];
    return [{id:field+identifier(r),date,day,kind:field,risk,title:label+" · #"+r.id+" · "+riskLabels[risk],
      subtitle:r.client+" · "+(r.owner||"Sem responsável"),path:path(r)}];
  }));
}

function snapshot(r:RecordState){
  return {status:r.status,priority:r.priority,requested:r.commitment.requested,owner:r.owner,
    promise:r.commitment.promise,agreed:r.commitment.agreed,sla:r.sla?.toISOString()??null,
    ...(r.deliveryScope?{deliveryScope:r.deliveryScope}:{}),version:r.version,movement:r.movement,interaction:r.interaction??null};
}
type Snapshot = ReturnType<typeof snapshot>;
export function changes(a:Snapshot,b:Snapshot){
  const labels:string[] = [];
  if(a.status!==b.status) labels.push("Status · "+(b.status||"Sem status"));
  if(a.priority!==b.priority || a.requested!==b.requested) labels.push("Prioridade alterada");
  if(a.owner!==b.owner) labels.push("Responsável alterado");
  if(!b.deliveryScope && a.sla!==b.sla) labels.push("SLA alterado");
  if(a.deliveryScope && b.deliveryScope && a.deliveryScope!==b.deliveryScope)
    labels.push("Previsão de entrega · "+b.deliveryScope);
  if(a.promise!==b.promise) labels.push("Promessa · "+(b.promise?.split("-").reverse().join("/")||"removida"));
  if(a.agreed!==b.agreed) labels.push("Prazo combinado · "+(b.agreed?.split("-").reverse().join("/")||"removido"));
  if(a.version!==b.version) labels.push("Entrega atualizada");
  if(b.interaction && a.interaction!==b.interaction) labels.push("Nova interação no atendimento");
  if(!labels.length && a.movement!==b.movement) labels.push("Nova interação ou atualização");
  return labels;
}

type LogEntry = {key:string;message:string;at:string};
export async function trackingEvents(user:Access){
  if(!scoped(user) && !canBrowseImplementation(user)) return [];
  const lead = scoped(user) && user.permissions?.includes("implementation-lead") && !user.permissions.includes("implementation-consultant");
  const subscriptions = await prisma.systemSetting.findMany({where:{key:{startsWith:prefix(user)}},select:{key:true,value:true}});
  if(!subscriptions.length && !lead) return [];
  const {map} = await records(user);
  const follows = new Map(subscriptions.map(s=>[s.key,s.value]));
  const now = new Date();
  const result:AppNotification[] = [];
  for(const [id,r] of map){
    const key = prefix(user)+id;
    const raw = follows.get(key);
    if(!raw && !(lead && r.phase==="implementation" && r.kind==="task"))continue;
    const base = "impl:"+user.userId+":"+r.kind+":"+r.id+":watch:"+id.slice(0,16)+":";
    const title = (r.kind==="task"?"Tarefa":"Ticket")+" #"+r.id+" · "+r.client;
    if(raw){
      const stored:{snapshot:Snapshot;events:LogEntry[]} = JSON.parse(raw);
      const next = snapshot(r);
      const labels = changes(stored.snapshot,next);
      if(labels.length){
        stored.events = [{key:randomUUID(),at:now.toISOString(),message:labels.join(" · ")},...stored.events].slice(0,15);
        const written = await prisma.systemSetting.updateMany({where:{key,value:raw},
          data:{value:JSON.stringify({snapshot:next,events:stored.events})}});
        if(!written.count)continue;
      }
      for(const event of stored.events) if(Date.parse(event.at)>+now-30*86400000)
        result.push({key:base+event.key,kind:"OPERATION_ALERT",title,message:event.message,occurredAt:new Date(event.at),path:path(r)});
    }
    for(const {field,label,day,risk} of deadlines(r,now)){
      if(risk==="safe") continue;
      const at = new Date(day+"T00:00:00-03:00");
      if(risk==="soon")at.setUTCDate(at.getUTCDate()-2);
      if(risk==="overdue")at.setTime(field==="sla" && r.sla ? +r.sla : +at+86400000);
      result.push({key:base+field+":"+day+":"+risk,kind:"OPERATION_ALERT",title,occurredAt:at,
        message:label+" · "+riskLabels[risk]+" · "+day.split("-").reverse().join("/"),path:path(r)});
    }
  }
  return result;
}

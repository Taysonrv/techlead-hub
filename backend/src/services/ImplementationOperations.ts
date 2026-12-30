import { taskTiming } from "../domain/AzureDelivery";
import { createHash } from "node:crypto";
import { prisma } from "../database/prisma";
import { reject } from "../domain/Implementation";

export type Target = { kind:"task"|"ticket"; id:number; client:string; phase:string };
export const identifier = (t:Target) => createHash("sha256").update(JSON.stringify([t.kind,t.id,t.client,t.phase])).digest("hex");
export const deadlineKey = (t:Target) => "implementation.due."+identifier(t);
export const contactKey = (t:Target) => "implementation.contact."+identifier(t);
export type Contact = {at:string; by:number; kind:"request"|"reply"; note:string; impact:string; next:string|null};
export type ContactLog = {revision:string|null; entries:Contact[]};
export const contactLog = (raw?:string|null):ContactLog => raw ? JSON.parse(raw) : {revision:null,entries:[]};
export function contactEntry(body:Record<string,unknown>,userId:number,now:Date):Contact {
  const {kind,note,impact,next} = body;
  if (kind!=="request" && kind!=="reply") return reject("Selecione cobrança ou retorno.");
  if(typeof note!=="string" || !note.trim() || note.length>1000 || typeof impact!=="string" || impact.length>400)
    return reject("Informe o registro em até 1.000 caracteres e o impacto em até 400.");
  if(next!==null && (typeof next!=="string" || !/^20\d\d-\d\d-\d\d$/.test(next) ||
    !Number.isFinite(Date.parse(next)) || new Date(next).toISOString().slice(0,10)!==next))
    return reject("Data de cobrança inválida.");
  return {kind,note:note.trim(),impact:impact.trim(),next:next as string|null,by:userId,at:now.toISOString()};
}

type Link = {id:number;source:string};
type Ref = {client:string;phase:string};
type Revision = {at:string;by:number|null;before:string|null;after:string|null};
type Dates = {promise?:string|null;agreed?:string|null;requested?:boolean};
type Signal = Ref & {id:number;sla:Date|null;changed:Date|null;promise:string|null;agreed:string|null;requested:boolean;
  lastContact:Contact|null;lastRequest:string|null;history:Revision[];edited:string|null};

// A carteira já filtrou produto, cliente e fase. Nunca use o número do Azure sozinho para ler um compromisso.
export async function taskSignals(view:{tasks:(Ref & {id:number})[]; tickets:(Ref & {taskLinks:Link[]})[]},
  items:{id:number;workItemType?:string;iterationPath?:string|null;slaLimit:Date|null;azureChangedAt:Date|null}[]) {
  const azure=new Map(items.map(t=>[t.id,t]));
  const targets=new Map<string,Signal>();
  function add({client,phase}:Ref,id:number,linked:boolean) {
    const key=identifier({kind:"task",id,client,phase});
    const item=linked ? azure.get(id) : null;
    if(targets.has(key) && !item)return;
    targets.set(key,{id,client,phase,...taskTiming(item??{}),changed:item?.azureChangedAt??null,
      requested:false,promise:null,agreed:null,lastRequest:null,lastContact:null,history:[],edited:null});
  }
  for(const t of view.tasks)add(t,t.id,true);
  for(const t of view.tickets)for(const l of t.taskLinks)add(t,l.id,l.source==="Azure DevOps");
  const list=[...targets.values()];
  for(let start=0; start<list.length; start+=2000) {
    const batch=list.slice(start,start+2000);
    const due=new Map(batch.map(t=>[deadlineKey({...t,kind:"task"}),t]));
    const contacts=new Map(batch.map(t=>[contactKey({...t,kind:"task"}),t]));
    const [stored,audits]=await Promise.all([
      prisma.systemSetting.findMany({where:{key:{in:[...due.keys(),...contacts.keys()]}},select:{key:true,value:true}}),
      prisma.auditLog.findMany({where:{action:"IMPLEMENTATION_TASK_DATES",entityId:{in:[...due.keys()]}},
        orderBy:{id:"asc"},select:{createdAt:true,userId:true,entityId:true,metadata:true}}),
    ]);
    for(const row of stored){
      const t=due.get(row.key);
      if(t){
        const d=JSON.parse(row.value) as Dates;
        t.promise=d.promise??null;t.agreed=d.agreed??null;t.requested=!!d.requested;
      }
      const target=contacts.get(row.key);
      if(target){
        const entries=contactLog(row.value).entries;
        target.lastContact=entries.at(-1)??null;
        target.lastRequest=entries.slice().reverse().find(e=>e.kind==="request")?.at??null;
      }
    }
    for(const row of audits){
      const t=due.get(row.entityId??"");
      if(!t)continue;
      const change=row.metadata as {before?:Dates;after?:Dates}|null;
      const before=change?.before?.promise??null,after=change?.after?.promise??null;
      t.edited=row.createdAt.toISOString();
      if(before!==after)t.history.push({at:t.edited,by:row.userId,before,after});
    }
  }
  return list;
}

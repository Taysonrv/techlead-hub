import { deliveryScope } from "../domain/AzureDelivery";
import { prisma } from "../database/prisma";
import { AZURE_PRODUCTIVITY_TYPES } from "../domain/AzureProductivityRules";
import { deliveryVersions } from "../domain/AzureDeliveryVersion";
import { buildClientSectorReport, reportSectorKey, sectorOptions } from "../domain/ClientSectorReport";
import { canConfigureImplementation, productionPortfolio, reject, scoped, visiblePortfolio } from "../domain/Implementation";
import { buildManagementReport, isReportProblemCategory, type ReportSelection } from "../domain/ManagementReport";
import { reportAdjustmentType, REPORT_ADJUSTMENT_LABEL } from "../domain/ReportAdjustment";
import { normalizeOperationalText as norm } from "../domain/OperationalLifecycleRules";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { canAccessRoutine } from "../middlewares/roleMiddleware";
import { loadProjectRecords, readPortfolio } from "./ImplementationService";

type User = Pick<NonNullable<AuthenticatedRequest["auth"]>, "userId"|"permissions"|"role">;
type Phase = "implementation" | "production";
export function canReadAnalytics(user: User, phase: string, routine: "clients"|"reports") {
  if (!canConfigureImplementation(user)) return false;
  if (scoped(user)) return phase === "implementation" ||
    (phase === "production" && user.permissions?.includes("implementation-production") === true);
  return phase === "implementation" && canAccessRoutine(user, routine);
}

export async function loadAnalytics(user: User, phase: string, routine: "clients"|"reports") {
  if (!canReadAnalytics(user, phase, routine)) reject("Carteira indisponível para este perfil.",403);
  const allowed = visiblePortfolio((await readPortfolio()).config,user);
  const projects = phase === "production"
    ? [...allowed.projects.filter(p => !!p.live), ...productionPortfolio(allowed,user)]
    : allowed.projects.filter(p => !p.productionOnly);
  return analyticsData(await loadProjectRecords({...allowed,projects},phase === "production",true),
    projects.map(p=>p.client),phase === "production" ? "production" : "implementation");
}

export function analyticsData(data:Awaited<ReturnType<typeof loadProjectRecords>>,clients:string[],phase:Phase) {
  const rows = new Map(data.rows.map(row => [row.movideskId,row]));
  const items = new Map(data.items.map(item => [item.id,item]));
  const tickets = data.tickets.filter(t=>t.phase===phase).map(t=>{
    const row = rows.get(t.id)!;
    const link = t.taskLinks.find(l=>l.id===row.taskNumber) ?? (t.taskLinks.length===1?t.taskLinks[0]:undefined);
    return {
      id:row.id, protocol:row.protocol, contact:row.contact, movideskId:t.id, client:t.client, ticketType:row.ticketType, subject:t.subject,
      owner:t.owner, ownerTeam:row.ownerTeam, team:row.ownerTeam, createdBy:row.createdBy, category:row.category,
      origin:row.origin, cause:row.cause, causeDetail:row.causeDetail, status:t.status, baseStatus:t.baseStatus, urgency:t.urgency,
      businessArea:row.businessArea, department:row.department, service:row.service, serviceFirstLevel:row.serviceFirstLevel,
      serviceSecondLevel:row.serviceSecondLevel, serviceThirdLevel:row.serviceThirdLevel, createdDate:row.createdDate,
      resolvedDate:t.completed?row.resolvedDate:null, closedDate:t.completed?row.closedDate:null, reopenedDate:row.reopenedDate,
      dueDate:t.due, slaPaused:t.paused, projectSla:t.sla, solutionSlaIndicator:null,
      firstResponseDueDate:row.slaResponseDueDate??row.firstResponseDueDate,firstResponseDate:row.slaRealResponseDate??row.firstResponseDate,
      lifetimeMinutes:row.lifetimeMinutes,stoppedMinutes:row.stoppedMinutes,resolvedInFirstCall:row.resolvedInFirstCall,
      taskNumber:link?.id??null, taskType:link?.type??null, taskStatus:link?.state??null,
      deliveredVersion:link?.version??null, isWithSimer:true, actions:[] as {description:string|null}[],
    };
  }).sort((a,b)=>+b.createdDate-+a.createdDate);
  // Nunca propagar participantes, títulos ou referências de outros clientes em tarefas compartilhadas.
  const tasks = new Map<string, ReturnType<typeof taskRow>>();
  function taskRow(id:number,client:string,linked:number[],own:boolean) {
    const item = items.get(id)!;
    return {
      id, client, linked, title:own?item.title:"Andamento pelo atendimento vinculado", state:item.state,
      workItemType:item.workItemType, deliveryScope:deliveryScope(item), deliveredVersion:item.deliveredVersion, createdAt:item.azureCreatedAt!,
      assignedToName:item.assignedToName, createdByName:own?item.createdByName:null, azureChangedAt:item.azureChangedAt,
      azureClosedAt:item.azureClosedAt, stateChangedAt:item.stateChangedAt, module:own?item.module:null, process:own?item.process:null,
      tags:own?item.tags:null, criticality:own?item.criticality:null, prioritized:own?item.prioritized:null, blockedProcess:false,
      participantClients:null, participantMovideskTickets:null as string|null, movideskTicket:null as number|null,
    };
  }
  const key = (client:string,id:number)=>JSON.stringify([client,id]);
  for (const task of data.tasks) if(task.phase===phase) {
    tasks.set(key(task.client,task.id),{...taskRow(task.id,task.client,[],true),blockedProcess:task.blocked});
  }
  for (const t of data.tickets) if(t.phase===phase) for (const l of t.taskLinks) {
    if (l.source!=="Azure DevOps" || !items.has(l.id)) continue;
    const k = key(t.client,l.id);
    const task = tasks.get(k) ?? {...taskRow(l.id,t.client,[],false),blockedProcess:l.blocked};
    task.linked.push(t.id);
    task.movideskTicket ??= t.id;
    task.participantMovideskTickets = task.linked.join(",");
    tasks.set(k,task);
  }
  return {phase,clients:unique(clients),tickets,tasks:[...tasks.values()]};
}

export type Analytics = ReturnType<typeof analyticsData>;
const unique = (values:(string|null|undefined)[]) => [...new Set(values.flatMap(v=>v?.trim()?[v.trim()]:[]))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
const group = (value:string|null) => reportAdjustmentType(value)?REPORT_ADJUSTMENT_LABEL:value;
export function analyticsOptions({clients,tickets,tasks}:Analytics) {
  return {clients, analysts:unique([...tickets.map(t=>t.owner),...tasks.flatMap(t=>[t.assignedToName,t.createdByName])]),
    categories:unique(tickets.map(t=>group(t.category))),problemCategories:unique(tickets.map(t=>t.category).filter(isReportProblemCategory)),
    ticketStatuses:unique(tickets.map(t=>t.status)),workItemTypes:unique(tasks.map(t=>group(t.workItemType))),
    azureStates:unique(tasks.map(t=>t.state)),versions:unique(tasks.flatMap(t=>deliveryVersions(t.deliveredVersion))).reverse()};
}

export function analyticsReport(data:Analytics,selection:ReportSelection) {
  const {scope,filters:f,from,to}=selection;
  const match=(value:string|null,filter?:string)=>!filter || norm(value)===norm(filter);
  const inside=(date:Date)=>date>=from && date<=to;
  const azureOnly=scope==="development"||scope==="versions";
  const tickets=azureOnly?[]:data.tickets.filter(t=>inside(t.createdDate) && (!f.client||f.client===t.client) &&
    match(t.owner,f.analyst) && match(t.status,f.ticketStatus) && match(group(t.category),f.category));
  const ids=new Set(tickets.map(t=>t.movideskId));
  const filtered=(!azureOnly&&scope!=="executive"?[]:data.tasks).flatMap(t=>{
    if (!inside(t.createdAt) || (f.client && f.client!==t.client) || !match(t.state,f.azureState) ||
      (!match(t.assignedToName,f.analyst) && !match(t.createdByName,f.analyst)) ||
      !match(group(t.workItemType),f.workItemType) ||
      (scope!=="versions" && norm(t.workItemType)!==norm(AZURE_PRODUCTIVITY_TYPES.correction))) return [];
    if (scope==="executive" && (f.category || f.ticketStatus) && !t.linked.some(id=>ids.has(id))) return [];
    const versions=deliveryVersions(t.deliveredVersion).filter(v=>match(v,f.version));
    return (scope==="versions" || f.version) && !versions.length ? [] : [{...t,versions}];
  });
  const tasks=new Map<number,typeof filtered[number]>();
  for (const task of filtered) if(!tasks.has(task.id)) tasks.set(task.id,task);
  const report=buildManagementReport(selection,tickets,[...tasks.values()]);
  const label=data.phase==="implementation"?"Implantação":"Produção";
  return {...report,title:report.title+" · "+label,basis:label+" · "+report.basis};
}

export function sectorData(data:Analytics,client:string) {
  const tickets=data.tickets.filter(t=>t.client===client);
  const tasks=data.tasks.filter(t=>t.client===client);
  const sectors=sectorOptions(client,tickets,tasks);
  return {sectors,report(params:{client:string;sector:string;from:string;to:string}) {
    const option=sectors.find(s=>s.key===reportSectorKey(params.sector));
    return option?{...buildClientSectorReport({...params,sector:option.key},tickets,tasks),sectorLabel:option.label}:null;
  }};
}

// Enriquecer o diagnóstico somente com ações públicas dos chamados já autorizados.
export async function sectorReport(data:Analytics,params:{client:string;sector:string;from:string;to:string}) {
  const scopedTickets=data.tickets.filter(t=>t.client===params.client);
  const ids=scopedTickets.map(t=>t.movideskId);
  const evidence=ids.length?await prisma.ticket.findMany({
    where:{movideskId:{in:ids},isDeleted:false,ticketType:2},
    select:{movideskId:true,actions:{where:{type:2,isDeleted:false},orderBy:[{createdDate:"desc"},{id:"desc"}],take:6,select:{description:true}}},
  }):[];
  const actions=new Map(evidence.map(t=>[t.movideskId,t.actions]));
  const tickets=scopedTickets.map(t=>({...t,actions:actions.get(t.movideskId)??[]}));
  return sectorData({...data,tickets},params.client).report(params);
}

export async function clientSnapshot(data:Analytics) {
  const ids=data.tickets.map(t=>t.movideskId);
  const surveys=ids.length?await prisma.movideskSurveyResponse.findMany({
    where:{ticketId:{in:ids},type:2},orderBy:[{ticketId:"asc"},{responseDate:"desc"}],
    select:{ticketId:true,value:true,responseDate:true},
  }).catch((error:unknown)=>{
    // Instalações sem a tabela opcional de pesquisas ainda podem consultar os atendimentos.
    if (error && typeof error==="object" && "code" in error && error.code==="P2021") return null;
    throw error;
  }):[];
  const byTicket=new Map<number,{value:number;responseDate:Date}[]>();
  for (const row of surveys??[]) if(row.ticketId && row.value!=null && row.responseDate) {
    const list=byTicket.get(row.ticketId)??[];
    list.push({value:row.value,responseDate:row.responseDate});
    byTicket.set(row.ticketId,list);
  }
  const links=new Map(data.tasks.map(t=>[JSON.stringify([t.client,t.id]),t]));
  return {clients:data.clients,surveysAvailable:surveys!==null,tickets:data.tickets.map(t=>{
    const surveyResponses=byTicket.get(t.movideskId)??[];
    const survey=surveyResponses[0];
    const task=links.get(JSON.stringify([t.client,t.taskNumber]));
    return {...t,surveyResponses,satisfactionScore:survey?.value??null,satisfactionDate:survey?.responseDate??null,
      azureWorkItem:task ? {
        id:task.id,title:task.title,state:task.state,workItemType:task.workItemType,deliveryScope:task.deliveryScope,assignedToName:task.assignedToName,
        criticality:task.criticality,deliveredVersion:task.deliveredVersion,prioritized:task.prioritized,
        blockedProcess:task.blockedProcess,azureChangedAt:task.azureChangedAt,azureClosedAt:task.azureClosedAt,stateChangedAt:task.stateChangedAt,
      }:null};
  })};
}

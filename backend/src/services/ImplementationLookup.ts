import { searchCandidates } from "./HubSearch";
import { deliveryScope, withDeliveryScope } from "../domain/AzureDelivery";
import { prisma } from "../database/prisma";
import { canBrowseImplementation, scoped, visiblePortfolio, productionPortfolio, phaseAt, reject, type Access } from "../domain/Implementation";
import { resolveSimerClient, portfolioNames, coopermutumSubjectScope, COOPERMUTUM, OPERATIONAL_SCOPE_START } from "../domain/OperationalScope";
import { AZURE_PRODUCTIVITY_TYPES } from "../domain/AzureProductivityRules";
import { readPortfolio, ticketProject, matrixScope, routeMatrix } from "./ImplementationService";
import { azureDevOpsConfiguration } from "./AzureDevOpsClient";

const identity = (text: string) => text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const scopeFields = { id:true, movideskId:true, createdBy:true, client:true, subject:true, ticketType:true, createdDate:true, ownerTeam:true, service:true,
  serviceFirstLevel:true, serviceSecondLevel:true, serviceThirdLevel:true } as const;
async function context(user:Access) {
  if (!canBrowseImplementation(user) && !scoped(user)) reject("Sem acesso à Central.",403);
  const allowed = visiblePortfolio((await readPortfolio()).config,user);
  const production = user.role==="ADMIN" || !!user.permissions?.includes("implementation-production");
  const projects = new Map([...allowed.projects,...productionPortfolio(allowed,user)].map(p=>[p.client,p]));
  return {projects,production};
}
export async function implementationSearch(user:Access, value:string, global=false, candidates?: Awaited<ReturnType<typeof searchCandidates>>) {
  const q=value.trim().replace(/^#(?=\d)/,"").slice(0,120);
  const key=identity(q);
  if(key.length<2) return [];
  const {projects,production}=await context(user);
  const clients=[...projects.values()].filter(p=>!global || !p.productionOnly);
  if(!clients.length) return [];
  const hits=clients.filter(p=>[p.client,...portfolioNames(p.client)].some(n=>identity(n).includes(key)))
    .sort((a,b)=>Number(identity(b.client)===key)-Number(identity(a.client)===key));
  const id=/^\d{1,9}$/.test(q)?Number(q):null;
  const found = candidates ?? await searchCandidates(q, true, true);
  const contains={contains:q,mode:"insensitive" as const};
  const same={in:hits.flatMap(p=>portfolioNames(p.client)),mode:"insensitive" as const};
  const coop=projects.has(COOPERMUTUM)?[coopermutumSubjectScope()]:[];
  const accessible={in:clients.flatMap(p=>portfolioNames(p.client)),mode:"insensitive" as const};
  const byClient=[{client:same},...(hits.some(p=>p.client===COOPERMUTUM)?coop:[])];
  const [tickets,tasks]=await Promise.all([
    prisma.ticket.findMany({where:{ticketType:2,isDeleted:false,createdDate:{gte:OPERATIONAL_SCOPE_START},
      AND:[{OR:[{client:accessible},matrixScope,...coop]},{OR:[...byClient,{id:{in:found.tickets}},{subject:contains},{createdBy:contains},...(id?[{movideskId:id}]:[])]}]},
      select:{...scopeFields,movideskId:true,status:true,owner:true,taskNumber:true,taskStatus:true},
      orderBy:{createdDate:"desc"},take:40}),
    prisma.azureWorkItem.findMany({where:{client:accessible,azureCreatedAt:{gte:OPERATIONAL_SCOPE_START},
      workItemType:{in:Object.values(AZURE_PRODUCTIVITY_TYPES),mode:"insensitive"},
      OR:[{client:same},{id:{in:found.tasks}},{title:contains},...(id?[{id}]:[])]},
      select:{id:true,workItemType:true,iterationPath:true,azureCreatedAt:true,title:true,client:true,state:true,areaPath:true},orderBy:{azureChangedAt:"desc"},take:32}),
  ]);
  const link=(client:string,phase:string)=>"/implantacao?cliente="+encodeURIComponent(client)+"&fase="+phase;
  const results=hits.slice(0,5).map(p=>({id:"project-"+p.client,type:"Cliente",title:p.client,
    subtitle:p.productionOnly?"SIMER · Produção":p.live?"Central de Implantação · Histórico":"Central de Implantação · "+p.stage,
    path:link(p.client,p.productionOnly?"production":"implementation")}));
  await routeMatrix(tickets);
  const records=tickets.flatMap(t=>{
    const match=ticketProject(t,projects,production);
    if(!match || (global && match.phase!=="implementation")) return [];
    const {project,phase}=match;
    return [{id:"ticket-"+t.movideskId,type:phase==="production"?"Produção":"Implantação",title:"#"+t.movideskId+" · "+t.subject,
      subtitle:project.client+" · "+t.status,path:link(project.client,phase)+"&ticket="+t.movideskId,
      details:{openedAt:t.createdDate,owner:t.owner,taskNumber:t.taskNumber,taskState:t.taskStatus}}];
  });
  const work=tasks.flatMap(t=>{
    const p=projects.get(resolveSimerClient(t.client)??"");
    if(!p || !t.azureCreatedAt || /\bagrosys\b/i.test(t.areaPath+" "+t.title))return [];
    const phase=phaseAt(p,t.azureCreatedAt);
    if(!phase || (phase==="production" && (!production || global))) return [];
    return [{id:"task-"+t.id,type:t.workItemType,title:"#"+t.id+" · "+t.title,subtitle:[p.client,t.state,deliveryScope(t)].filter(Boolean).join(" · "),
      path:link(p.client,phase)+"&task="+t.id}];
  });
  return [...results,...records.slice(0,8),...work.slice(0,5)];
}

// O painel consulta um registro por vez. Só a carteira própria recebe o detalhe completo.
export async function implementationDetail(user:Access,kind:string,id:number) {
  if(!Number.isSafeInteger(id)||id<=0||id>2147483647) reject("Identificador inválido.");
  const {projects,production}=await context(user);
  if(kind==="ticket"){
    const row=await prisma.ticket.findFirst({where:{movideskId:id,ticketType:2,isDeleted:false},
      select:{...scopeFields,protocol:true,createdBy:true,contact:true,origin:true,cause:true,causeDetail:true,justification:true,
        slaAgreement:true,slaAgreementRule:true,firstResponseDate:true,firstResponseDueDate:true,slaResponseDueDate:true,
        slaSolutionTimeMinutes:true,slaResponseTimeMinutes:true,stoppedWorkingMinutes:true,responseSlaIndicator:true,
        resolvedDate:true,closedDate:true,lastActionDate:true,lastUpdate:true,canceledDate:true,reopenedDate:true,registeredVersion:true,
        statusHistories:{select:{status:true,changedDate:true,changedByName:true},orderBy:{changedDate:"desc"},take:20}}});
    if(row) await routeMatrix([row]);
    if(row && ticketProject(row,projects,production))return {...row,url:"https://suporte.aliare.co/Ticket/Edit/"+id};
  }
  if(kind==="task"){
    const row=await prisma.azureWorkItem.findFirst({where:{id,azureCreatedAt:{gte:OPERATIONAL_SCOPE_START},
      workItemType:{in:Object.values(AZURE_PRODUCTIVITY_TYPES),mode:"insensitive"}},
      select:{workItemType:true,client:true,areaPath:true,title:true,iterationPath:true,azureCreatedAt:true,azureChangedAt:true,azureClosedAt:true,
        reason:true,createdByName:true,changedByName:true,boardColumn:true,module:true,process:true,origin:true,criticality:true,
        registeredVersion:true,prioritized:true,impactScale:true,defectType:true,correctionType:true,slaLimit:true,revision:true,
        description:true,technicalSolution:true,workaround:true}});
    const project=projects.get(resolveSimerClient(row?.client)??"");
    const phase=project && row?.azureCreatedAt && phaseAt(project,row.azureCreatedAt);
    if(row && phase && (phase==="implementation"||production) && !/\bagrosys\b/i.test(row.areaPath+" "+row.title)) {
      let url:string|null=null;
      try{
        const {organization,project}=azureDevOpsConfiguration();
        if(organization&&project) url="https://dev.azure.com/"+encodeURIComponent(organization)+"/"+encodeURIComponent(project)+"/_workitems/edit/"+id;
      }catch { /* A configuração é opcional. */ }
      const history=await prisma.$queryRaw<{field:string;newValue:string|null;changedAt:Date}[]>`
        SELECT "field","newValue","changedAt" FROM "AzureWorkItemHistory" WHERE "workItemId"=${id}
        AND "field" IN ('state','assignedToName','blockedProcess','prioritized','deliveredVersion','registeredVersion','iterationPath')
        ORDER BY "changedAt" DESC LIMIT 20`;
      return {...withDeliveryScope(row),url,history};
    }
  }
  return reject("Registro indisponível nesta carteira.",404);
}

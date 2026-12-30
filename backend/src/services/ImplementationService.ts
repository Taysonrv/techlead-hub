import { deliveryScope, isEvolution } from "../domain/AzureDelivery";
import { taskSignals } from "./ImplementationOperations";
import { authorIndex, emailKey, memberKeys, nameKey, type Author } from "../domain/ImplementationAuthors";
import { randomUUID } from "node:crypto";
import { matchCustomer } from "../domain/ImplementationMatching";
import { saveOperation } from "./ImplementationStorage";
import { publishChanges } from "../jobs/ImplementationLive";
import { identifyTicketSector } from "../domain/ClientSectorReport";
import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { productionPortfolio, canBrowseImplementation, editPortfolio, initialPortfolio, restorePortfolio, phaseAt, reject, scoped, visiblePortfolio, type Access, type Portfolio } from "../domain/Implementation";
import { SIAGRI_ORGANIZATIONS, COOPERMUTUM, coopermutumSubjectScope, isCoopermutumSubject, applyProjectScope, isSimerOperationalTeam, OPERATIONAL_SCOPE_START, portfolioNames, resolveSimerClient, SIMER_EXCLUDED_PRODUCTS } from "../domain/OperationalScope";
import { adjustmentOf, azureNature, movideskLink } from "../domain/ImplementationAdjustments";
import { AZURE_PRODUCTIVITY_TYPES } from "../domain/AzureProductivityRules";
import { normalizeOperationalText as norm } from "../domain/OperationalLifecycleRules";
import { hasQualityField, qualityTaskActive, qualityTaskCompleted, qualityTicketFinalized, qualityTicketOpen } from "../domain/OperationalQualityEvidence";
import { coordinationDateBoundary, coordinationDayKey } from "../domain/CoordinationPeriod";

const key = "implementation.simer.v1";
let applied = "";
function apply(config: Portfolio) {
  if (applied === config.revision) return;
  applyProjectScope(config.projects);
  applied = config.revision;
}
export async function readPortfolio() {
  const row = await prisma.systemSetting.findUnique({ where: { key }, select: { value: true } });
  const config: Portfolio = row ? restorePortfolio(JSON.parse(row.value)) : initialPortfolio();
  apply(config);
  return { config, row };
}
export const members = () => prisma.user.findMany({
  where: { active: true, approvalStatus: "APPROVED" }, select: { id: true, name: true, email: true, movideskOwnerName: true, permissions: true, role: true, updatedAt:true },
  orderBy: { name: "asc" },
});
const eligibleConsultant = (m: Awaited<ReturnType<typeof members>>[number]) =>
  m.role !== "ADMIN" && Array.isArray(m.permissions) && m.permissions.includes("implementation-consultant") && !m.permissions.includes("implementation-lead");
export const eligibleLead = (user: Awaited<ReturnType<typeof members>>[number]) => user.role !== "ADMIN"
  && Array.isArray(user.permissions) && user.permissions.includes("implementation-lead") && !user.permissions.includes("implementation-consultant");

export async function saveProject(user: Access, input: { revision: string; create: boolean; project: Portfolio["projects"][number] }) {
  const admin = user.role === "ADMIN";
  if (!admin && (!user.permissions?.includes("implementation-lead") || user.permissions.includes("implementation-consultant")))
    reject("Acesso somente para leitura.", 403);
  if (typeof input?.project?.client !== "string" || typeof input.create !== "boolean") reject("Projeto inválido.");
  const { config, row } = await readPortfolio();
  if (input.revision !== config.revision) reject("A carteira mudou. Reabra o projeto antes de salvar.", 409);
  const client = input.project.client.trim();
  const exists = config.projects.some(p => p.client === client);
  if (input.create === exists) reject(exists ? "Este projeto já existe." : "Projeto indisponível.",409);
  const projects = input.create ? [...config.projects, input.project] :
    config.projects.map(p => p.client === client ? input.project : p);
  const all = await members();
  const next = editPortfolio(config, { revision: input.revision, teams: config.teams, projects },
    admin, all.map(m => m.id), new Date(), all.filter(eligibleConsultant).map(m => m.id), user.userId);
  const project = next.projects.find(p => p.client === client)!;
  if (input.create && !admin) project.lead = user.userId;
  await commitPortfolio(user, { config, row }, next, all, undefined, false);
  return { revision: next.revision, project };
}

export async function savePortfolio(user: Access, input: Portfolio & { enableLead?: {id:number; version:string} }) {
  const admin = user.role === "ADMIN";
  if (!admin && (!user.permissions?.includes("implementation-lead") || user.permissions.includes("implementation-consultant"))) reject("Acesso somente para leitura.", 403);
  const { config, row } = await readPortfolio();
  const all = await members();
  const assignable = all.filter(eligibleConsultant).map(m => m.id);
  const next = editPortfolio(config, input, admin, all.map(m => m.id), new Date(), assignable, user.userId);
  return commitPortfolio(user, {config,row}, next, all, input.enableLead, admin && input.recipientId !== undefined);
}

export async function commitPortfolio(user: Access, {config,row}: Awaited<ReturnType<typeof readPortfolio>>,
  next: Portfolio, all: Awaited<ReturnType<typeof members>>, grant: {id:number;version:string}|undefined,
  validateRecipient: boolean, extra?: (tx: Prisma.TransactionClient) => Promise<void>) {
  const admin = user.role === "ADMIN";
  const recipient = all.find(m=>m.id===next.recipientId);
  if (grant && (!admin || !recipient || recipient.role==="ADMIN" || grant.id!==recipient.id ||
      grant.version!==recipient.updatedAt.toISOString() || eligibleLead(recipient)))
    reject("Conta ou perfil alterado. Atualize a Central e confira o destinatário.",409);
  if (!grant && next.recipientId && (next.recipientId!==config.recipientId || validateRecipient)
      && (!recipient || !eligibleLead(recipient)))
    reject("O destinatário deve ter o perfil de liderança de Implantação ativo e aprovado.");
  const conflict = () => reject("Alteração simultânea. Atualize a página.", 409);
  const persist = async (db:Prisma.TransactionClient) => {
    const data = { value: JSON.stringify(next), encrypted: false, updatedById: user.userId };
    if (row) {
      const result = await db.systemSetting.updateMany({ where: { key, value: row.value }, data });
      if (!result.count) conflict();
    } else {
      try { await db.systemSetting.create({ data: { key, ...data } }); }
      catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") conflict();
        throw e;
      }
    }
  };
  if (grant && recipient) {
    // Troca explícita de área e destinatário devem ser confirmados na mesma transação.
    const permissions = ["implementation-lead", ...["knowledge","implementation-production"].filter(k=>
      Array.isArray(recipient.permissions) && recipient.permissions.includes(k))];
    if(config.recipientId===recipient.id)next.alertsSince=new Date().toISOString();
    await prisma.$transaction(async tx=>{
      const result=await tx.user.updateMany({where:{id:recipient.id,updatedAt:recipient.updatedAt,
        active:true,approvalStatus:"APPROVED",role:{not:"ADMIN"}},data:{permissions}});
      if(!result.count)conflict();
      await persist(tx);
      await extra?.(tx);
      await tx.auditLog.create({data:{userId:user.userId,action:"IMPLEMENTATION_LEAD_ASSIGNED",
        entity:"User",entityId:String(recipient.id),metadata:{permissions}}});
    });
  } else if (extra) {
    await prisma.$transaction(async tx => { await persist(tx); await extra(tx); });
  } else await persist(prisma);
  apply(next);
  publishChanges();
}

const ticketSelect = {
  id: true, protocol:true, contact:true, causeDetail: true, resolvedInFirstCall: true, firstResponseDueDate: true, firstResponseDate: true,
  slaResponseDueDate: true, slaRealResponseDate: true, lifetimeMinutes: true, stoppedMinutes: true, origin: true,
  businessArea: true, department: true, reopenedDate: true, lastUpdate: true, lastActionDate: true, createdAt: true, movideskId: true, ticketType: true, client: true, subject: true, owner: true, ownerTeam: true, createdBy: true,
  category: true, cause: true, service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
  status: true, baseStatus: true, urgency: true, createdDate: true, resolvedDate: true, closedDate: true,
  dueDate: true, slaSolutionDueDate: true, slaPaused: true, taskNumber: true,
  taskType: true, taskStatus: true, deliveredVersion: true,
  ownerHistories: { select: { ownerName: true, ownerTeam: true } },
  actions: { where: { isDeleted: false }, select: { createdByName: true } },
} satisfies Prisma.TicketSelect;
type Row = Prisma.TicketGetPayload<{select: typeof ticketSelect}>;
type Member = Author & { consultant?:boolean; assignable?: boolean; rosterProjects?: string[] };

// O elenco serve para os indicadores. Somente os vínculos cadastrados no projeto concedem acesso.
function reportingMembers(all: Awaited<ReturnType<typeof members>>, config: Portfolio, roster: Portfolio["roster"], admin: boolean, manager = false) {
  const result = new Map<number, Member>();
  for (const account of all) {
    const {id, name, movideskOwnerName} = account;
    const assignable = admin || (manager && eligibleConsultant(account));
    if (assignable || config.projects.some(p => p.lead === id || p.consultants.includes(id)))
      result.set(id, { id, name, movideskOwnerName, email:account.email, ...(eligibleConsultant(account)?{consultant:true}:{}), ...(assignable ? {assignable} : {}) });
  }
  roster?.forEach((entry, index) => {
    const rosterProjects = config.projects.filter(p => (!entry.client || entry.client === p.client)
      && (!entry.goLive || (p.stage === "Virada" && !p.live && !p.productionOnly))).map(p => p.client);
    if (!rosterProjects.length) return;
    const found = all.filter(m => entry.email ? emailKey(m.email) === emailKey(entry.email) : nameKey(m.name) === nameKey(entry.name));
    const user = found.length === 1 ? found[0] : undefined;
    const id = user?.id ?? -(index + 1);
    result.set(id, { ...result.get(id), id, name: user?.name || entry.name,
      email: entry.email || user?.email, aliases:[entry.name, user?.movideskOwnerName ?? ""],
      movideskOwnerName: entry.owner || user?.movideskOwnerName || entry.name, rosterProjects });
  });
  // Um nome no Movidesk serve apenas para atribuição. Nunca cria conta ou acesso.
  const identities = new Map<string, Member[]>();
  for (const member of result.values()) for (const key of memberKeys(member))
    identities.set(key, [...(identities.get(key) ?? []), member]);
  let virtual = -1000;
  for (const p of config.projects) for (const name of p.consultantNames ?? []) {
    const key = nameKey(name);
    const matches = identities.get(key) ?? [];
    const member: Member = matches.length === 1 ? matches[0]! : { id: virtual--, name, movideskOwnerName: name };
    member.rosterProjects = [...new Set([...(member.rosterProjects ?? []), p.client])];
    result.set(member.id, member);
    identities.set(key,[member]);
  }
  return [...result.values()];
}
type MatrixRow = Pick<Row,"ticketType"|"id"|"movideskId"|"createdBy"|"subject"|"client">;
type Routing = { routedClient?: string | null; matchSource?: string };
export const matrixScope = {client:{in:SIAGRI_ORGANIZATIONS,mode:"insensitive" as const},
  OR:[{createdBy:{not:null}},{rawData:{path:["createdBy","email"],not:Prisma.AnyNull}}]};
const matrixKey = (id:number) => "implementation.matrix." + id;
export async function consultantDirectory() {
  const [{config}, all] = await Promise.all([readPortfolio(),members()]);
  return authorIndex(reportingMembers(all,config,config.roster,false,true));
}

// A coluna createdBy contém apenas o nome. Projetar somente o e-mail do autor,
// sem carregar o JSON completo nem enviar o endereço ao navegador.
async function authorEmails(rows: Pick<Row,"id">[]) {
  const emails = new Map<number,string>();
  const ids = [...new Set(rows.map(r=>r.id))];
  for(let start=0;start<ids.length;start+=5000){
    const people = await prisma.$queryRaw<{id:number;email:string|null}[]>(Prisma.sql`
      SELECT "id", "rawData"->'createdBy'->>'email' AS email
      FROM "Ticket" WHERE "id" IN (${Prisma.join(ids.slice(start,start+5000))})
    `);
    for(const person of people) if(person.email)emails.set(person.id,emailKey(person.email));
  }
  return emails;
}
export async function routeMatrix<T extends MatrixRow>(rows:T[], originalEmails?:Map<number,string>) {
  const candidates = rows.filter(r=>r.ticketType===2 && SIAGRI_ORGANIZATIONS.includes(r.client?.trim().toUpperCase() ?? ""));
  if(!candidates.length) return [];
  const authors = await consultantDirectory();
  const emails = originalEmails ?? (authors.emails.length ? await authorEmails(candidates) : new Map<number,string>());
  const eligible = candidates.filter(r=>authors.resolve(r.createdBy,emails.get(r.id))!=null);
  if(!eligible.length) return [];
  const [actions, overrides] = await Promise.all([
    prisma.ticket.findMany({where:{id:{in:eligible.map(t=>t.id)}},
      select:{id:true,actions:{where:{type:2,isDeleted:false},orderBy:{movideskActionId:"asc"},take:1,select:{description:true}}}}),
    prisma.systemSetting.findMany({where:{key:{in:eligible.map(t=>matrixKey(t.movideskId))}},select:{key:true,value:true}}),
  ]);
  const descriptions = new Map(actions.map(a=>[a.id,a.actions[0]?.description]));
  const links = new Map(overrides.map(o=>[o.key,o.value]));
  return eligible.map(row=>{
    const raw = links.get(matrixKey(row.movideskId)) ?? null;
    const override = raw && JSON.parse(raw);
    const match = matchCustomer(row.subject ?? "",descriptions.get(row.id) ?? null);
    const manual = override && override.client !== "auto";
    const client:string|null = manual ? override.client : match.client;
    const source = manual ? "Manual" : match.ambiguous ? "Ambíguo" : client ? "Automático" : "Pendente";
    Object.assign(row,{routedClient:client,matchSource:source});
    return {row,raw,client,source,author:authors.resolve(row.createdBy,emails.get(row.id))!,revision:override?.revision ?? null};
  });
}

function matrixChoices(config:Portfolio,row:Parameters<typeof ticketProject>[0]){
  const projects=new Map(config.projects.map(p=>[p.client,p]));
  return config.projects.filter(p=>ticketProject({...row,routedClient:p.client},projects,false)).map(p=>p.client);
}

export async function reviewMatrix(user:Access, change?:{id:number;client:string|null;revision:string|null}) {
  if (user.role!=="ADMIN" && (!user.permissions?.includes("implementation-lead") ||
      user.permissions.includes("implementation-consultant"))) reject("Acesso restrito à liderança.",403);
  if(change && !Number.isSafeInteger(change.id)) reject("Atendimento inválido.");
  const {config} = await readPortfolio();
  const rows = await prisma.ticket.findMany({where:{...matrixScope,ticketType:2,isDeleted:false,
    createdDate:{gte:OPERATIONAL_SCOPE_START},...(change?{movideskId:change.id}:{})},
    select:{id:true,movideskId:true,ticketType:true,createdDate:true,createdBy:true,subject:true,client:true,
      service:true,serviceFirstLevel:true,serviceSecondLevel:true,serviceThirdLevel:true,ownerTeam:true},
    orderBy:{createdDate:"desc"}});
  const result = [];
  for(const {row,raw,client,source,revision} of await routeMatrix(rows)) {
    const choices = matrixChoices(config,row);
    if(!choices.length || (client && !choices.includes(client))) continue;
    if(change) {
      if(change.revision!==revision) reject("Vínculo alterado. Atualize a lista.",409);
      if(change.client!==null && change.client!=="auto" && !choices.includes(change.client)) reject("Projeto inválido.");
      await saveOperation(user,matrixKey(change.id),"IMPLEMENTATION_MATRIX_LINK",
        {client:change.client,revision:randomUUID()},raw);
      return [];
    }
    result.push({id:row.movideskId,subject:row.subject,openedBy:row.createdBy,date:coordinationDayKey(row.createdDate),
      client,source,choices,revision});
  }
  if(change) reject("Atendimento fora da carteira.",404);
  return result.sort((a,b)=>Number(!!a.client)-Number(!!b.client));
}

export function ticketProject(t: Routing & Pick<Row, "ticketType"|"client"|"subject"|"createdDate"|"service"|"serviceFirstLevel"|"serviceSecondLevel"|"serviceThirdLevel"|"ownerTeam">,
  projects: Map<string,Portfolio["projects"][number]>, production:boolean) {
  if (t.createdDate < OPERATIONAL_SCOPE_START) return null;
  const byTitle = t.ticketType === 2 && isCoopermutumSubject(t.client, t.subject);
  const project = projects.get("routedClient" in t ? t.routedClient ?? "" : byTitle ? COOPERMUTUM : resolveSimerClient(t.client) ?? "");
  if (!project) return null;
  const phase = phaseAt(project, t.createdDate);
  if (!phase || (phase === "production" && !production)) return null;
  const product = [t.service, t.serviceFirstLevel, t.serviceSecondLevel, t.serviceThirdLevel, t.ownerTeam].map(nameKey).join(" ");
  const evidence = byTitle || t.routedClient ? product + " " + nameKey(t.subject) : product;
  if (/\bagrosys\b/.test(evidence) || SIMER_EXCLUDED_PRODUCTS.some(p => evidence.includes(norm(p)))) return null;
  if (!byTitle && !/\bsimer\b/.test(product)) return null;
  return { project, phase, byTitle };
}
// Mesma base do Dashboard. O fechamento pode contar como solução, mas não mede SLA.
function solutionSla(t: Row, solved: boolean, due: Date | null) {
  if (isEvolution(t.category)) return { sla:"excluded", slaReason:"Evolução acompanhada por escopo de entrega" };
  if (!solved) return { sla: "unmeasured", slaReason: "Sem solução final" };
  if (["adequacao", "solicitacao", "solicitacao de servico"].includes(norm(t.category)))
    return { sla: "excluded", slaReason: "Categoria fora do SLA de solução" };
  if (!t.resolvedDate || !Number.isFinite(+t.resolvedDate) || t.resolvedDate < t.createdDate)
    return { sla: "unmeasured", slaReason: "Resolução ausente ou inválida" };
  if (!due || !Number.isFinite(+due))
    return { sla: "unmeasured", slaReason: "Prazo de solução ausente ou inválido" };
  return { sla: t.resolvedDate <= due ? "within" : "outside", slaReason: "Horário da resolução comparado ao prazo" };
}

export function projectTickets(rows: (Row & Routing)[], config: Portfolio, users: Member[], production: boolean, now: Date, emails = new Map<number,string>()) {
  const teams = new Set(config.teams.map(nameKey).filter(Boolean));
  const projects = new Map(config.projects.map(p => [p.client, p]));
  const names = users.filter(m => m.consultant || m.rosterProjects ||
    config.projects.some(p => p.consultants.includes(m.id) || p.lead === m.id));
  const authors = authorIndex(names);
  const identity = authors.byName;
  const keyed = names.map(m=>({...m,keys:memberKeys(m)}));
  return rows.flatMap(t => {
    const match = ticketProject(t, projects, production);
    if (!match) return [];
    const { project, phase, byTitle } = match;
    const creator = authors.resolve(t.createdBy, emails.get(t.id));
    const creators = creator == null ? [] : [creator];
    const participants = new Set([t.owner, ...t.ownerHistories.map(o => o.ownerName), ...t.actions.map(a => a.createdByName)].map(nameKey));
    const people = keyed.filter(m => (project.consultants.includes(m.id) || project.lead === m.id || m.rosterProjects?.includes(project.client))
      && (creator === m.id || m.keys.some(k=>participants.has(k) && identity.get(k)===m.id)));
    const currentTeam = teams.has(nameKey(t.ownerTeam));
    const team = currentTeam || !!creators.length || people.length > 0 || t.ownerHistories.some(o => teams.has(nameKey(o.ownerTeam)));
    const support = !currentTeam && (isSimerOperationalTeam(t.ownerTeam) || /\bsuporte\b/.test(norm(t.ownerTeam)));
    const open = qualityTicketOpen(t);
    const solved = qualityTicketFinalized(t);
    const resolved = solved ? t.resolvedDate ?? t.closedDate : null;
    const completed = resolved && resolved >= t.createdDate ? resolved : null;
    const deadline = isEvolution(t.category) ? null : t.dueDate ?? t.slaSolutionDueDate;
    const due = deadline && deadline >= t.createdDate ? deadline : null;
    const missing = [
      !t.owner?.trim() && "Responsável", !hasQualityField(t.category, "category") && "Categoria",
      solved && !hasQualityField(t.cause, "cause") && "Causa", solved && !completed && "Data da solução",
    ].filter(Boolean);
    const taskLinks = movideskLink(t);
    return [{
      id: t.movideskId, client: project.client, matchSource:t.matchSource, sourceClient: byTitle || t.routedClient ? t.client : null, subject: t.subject, owner: t.owner, squad: t.ownerTeam,
      phase, team, currentTeam, support, participants: people.map(m=>m.id),
      creators, createdBy: creators.length || t.routedClient ? t.createdBy || names.find(m=>m.id===creator)?.name || null : null,
      assigned: people.filter(m => identity.get(nameKey(t.owner))===m.id).map(m => m.id),
      department: identifyTicketSector({ ...t, actions: [] }).area?.label ?? null,
      lastMovement: new Date(Math.max(+t.createdDate, +(t.lastActionDate ?? 0), +(t.lastUpdate ?? 0), +(t.reopenedDate ?? 0))),
      reopened: t.reopenedDate ? coordinationDayKey(t.reopenedDate) : null,
      baseStatus:t.baseStatus,status: t.status, urgency: t.urgency, category: t.category, open, solved, missing,
      critical: open && /^(critic[ao]|critical)$/.test(norm(t.urgency)),
      created: coordinationDayKey(t.createdDate), completed: completed && coordinationDayKey(completed),
      hours: completed && completed >= t.createdDate ? (completed.getTime() - t.createdDate.getTime()) / 3600000 : null,
      ...solutionSla(t, solved, due),
      due, paused: !isEvolution(t.category) && Boolean(t.slaPaused), overdue: Boolean(open && due && !t.slaPaused && due < now),
      taskNumber: t.taskNumber, taskType: t.taskType, taskLinks, adjustment: adjustmentOf({ ...t, taskLinks }),
      tasks: [] as number[], development: taskLinks.some(link => link.active),
    }];
  });
}

const taskSelect = {
  slaLimit:true, iterationPath:true, module:true, process:true, criticality:true, prioritized:true, createdByName:true,
  id: true, client: true, title: true, state: true, workItemType: true, assignedToName: true, deliveredVersion: true,
  azureClosedAt: true, stateChangedAt: true, revision: true, createdAt: true, tags: true, participantClients: true, azureChangedAt: true, areaPath: true, blockedProcess: true, movideskTicket: true, participantMovideskTickets: true, azureCreatedAt: true,
} satisfies Prisma.AzureWorkItemSelect;
type Task = Prisma.AzureWorkItemGetPayload<{select: typeof taskSelect}>;
export function linkProjectTasks(items: Task[], tickets: ReturnType<typeof projectTickets>, config: Portfolio, production: boolean) {
  const byId = new Map(tickets.map(t => [t.id, t]));
  const direct = new Map<number, number[]>();
  for (const t of tickets) if (t.taskNumber) direct.set(t.taskNumber, [...direct.get(t.taskNumber) ?? [], t.id]);
  const projects = new Map(config.projects.map(p => [p.client, p]));
  const tasks = items.flatMap(item => {
    if (!item.azureCreatedAt || /\bagrosys\b/.test(norm(item.areaPath) + " " + norm(item.title))) return [];
    const client = resolveSimerClient(item.client);
    const matrix = SIAGRI_ORGANIZATIONS.includes(item.client?.trim().toUpperCase() ?? "");
    const participants = new Set(item.participantClients?.split(/[;,|\r\n]+/).map(resolveSimerClient));
    const ids = new Set([...(direct.get(item.id) ?? []), item.movideskTicket,
      ...(item.participantMovideskTickets?.split(/[;,|\r\n]+/).map(s => s.trim()).filter(s => /^\d+$/.test(s)).map(Number) ?? [])]);
    const active = qualityTaskActive(item.state);

    const blocked = active && item.blockedProcess === true;
    const nature = azureNature(item);
    const done = qualityTaskCompleted(item.state);
    const finished = done ? item.azureClosedAt ?? item.stateChangedAt : null;
    const completed = finished && finished >= item.azureCreatedAt ? coordinationDayKey(finished) : null;
    const created = coordinationDayKey(item.azureCreatedAt);
    const linked: number[] = [];
    for (const id of ids) {
      const t = id && byId.get(id);
      if (!t) continue;
      const project = projects.get(t.client);
      if (!project || phaseAt(project, item.azureCreatedAt) !== t.phase) continue;
      const own = client === t.client;
      // Para demandas compartilhadas só entregamos o andamento, sem título ou tickets de outra carteira.
      if (!own && !participants.has(t.client) && item.client?.trim() && !(matrix && (t.client === COOPERMUTUM || t.matchSource))) continue;
      if (own) {
        linked.push(t.id);
        t.tasks.push(item.id);
      }
      const previous = t.taskLinks.find(link => link.id === item.id);
      t.taskLinks = t.taskLinks.filter(link => link.id !== item.id);
      t.taskLinks.push({ id: item.id, source: "Azure DevOps", state: item.state, type: item.workItemType, deliveryScope:deliveryScope(item),
        version: item.deliveredVersion || (qualityTaskCompleted(item.state) && previous?.done ? previous.version : null),
        owner: item.assignedToName, active, done, blocked, nature, created, completed,
        changed: item.azureChangedAt ? coordinationDayKey(item.azureChangedAt) : null });
    }
    const p = client && projects.get(client);
    if (!p) return [];
    const phase = phaseAt(p, item.azureCreatedAt);
    if (!phase || (phase === "production" && !production)) return [];
    return [{ id: item.id, client: p.client, phase,
      completed, created, active,
      title: item.title, type: item.workItemType, deliveryScope:deliveryScope(item), state: item.state, owner: item.assignedToName,
      version: item.deliveredVersion, blocked, linked }];
  });
  for (const t of tickets) {
    t.adjustment = adjustmentOf(t);
    t.development = t.taskLinks.some(link => link.active);
  }
  return tasks;
}

export async function implementationView(user: Access, withSignals=false) {
  if (!canBrowseImplementation(user) && !scoped(user)) reject("Perfil sem acesso à Central de Implantação.", 403);
  const { config } = await readPortfolio();
  const allowed = visiblePortfolio(config, user);
  const result = await portfolioData(user, allowed, config.roster);
  const canReview = user.role==="ADMIN" || (user.permissions?.includes("implementation-lead") &&
    !user.permissions.includes("implementation-consultant"));
  const pendingSIAGRI = canReview ? result.unlinked.flatMap(({row,author})=>
    matrixChoices(allowed,row).length ? [{id:row.movideskId, author, date:coordinationDayKey(row.createdDate)}] : []) : undefined;
  const signals=withSignals && (canReview || canBrowseImplementation(user)) ? await taskSignals(result.view,result.items) : undefined;
  return { ...result.view, ...(signals?{signals}:{}), ...(canReview?{pendingSIAGRI}:{}), ...(user.permissions?.includes("implementation-lead") ?
    { receivesAlerts: config.recipientId === user.userId && !!config.alertsSince } : {}) };
}

// A caixa da liderança usa os mesmos vínculos e limites da Central, sem carregar ações e históricos de pessoas.
export async function portfolioData(user: Access, allowed: Portfolio, roster: Portfolio["roster"], alerts = false, light = false) {
  const admin = user.role === "ADMIN";
  const productionProjects = alerts ? [] : productionPortfolio(allowed, user);
  const projects = [...allowed.projects, ...productionProjects];
  const reporting = { ...allowed, projects };
  const production = !alerts && (admin || user.permissions?.includes("implementation-production") === true);
  const accounts = members();
  const team = accounts.then(all=>reportingMembers(all, reporting, roster, admin, !!user.permissions?.includes("implementation-lead")));
  const {rows,items,tickets,tasks,now,unlinked} = await loadProjectRecords(reporting, production, alerts || light, team);
  const [all,users]=await Promise.all([accounts,team]);
  // Exibir a autoria de origem sem conceder crédito por nomes ambíguos e sem
  // expor integrantes do elenco restritos a outras fases ou projetos.
  const restrictedNames = new Set(roster?.flatMap(entry=>[nameKey(entry.name),nameKey(entry.owner)]));
  const originals = new Map(rows.map(r=>[r.movideskId,r.createdBy]));
  for (const ticket of tickets){
    const original = originals.get(ticket.id);
    if(!ticket.createdBy && original && !restrictedNames.has(nameKey(original))) ticket.createdBy = original;
  }
  const recipients = admin ? all.filter(m=>m.role!=="ADMIN").map(m=>({id:m.id,name:m.name,email:m.email,lead:eligibleLead(m),version:m.updatedAt?.toISOString()})).sort((a,b)=>Number(b.lead)-Number(a.lead)) : [];
  const publicMembers = users.map(({email: _email,aliases: _aliases,...member})=>member);
  const view = { config: allowed, productionProjects, users:publicMembers, tickets, tasks, production, recipients, today: coordinationDayKey(now), asOf: now };
  return { view, rows, items, unlinked };
}

// As análises e a Central aplicam os mesmos limites de projeto, produto, fase e vínculo.
export async function loadProjectRecords(reporting: Portfolio, production: boolean, light: boolean, team: Promise<Member[]> | Member[] = []) {
  const projects = reporting.projects;
  const scopes = projects.map(p => {
    const start = coordinationDateBoundary(p.start);
    const dates = {
      gte: start && start > OPERATIONAL_SCOPE_START ? start : OPERATIONAL_SCOPE_START,
      ...(!production && p.live ? { lt: coordinationDateBoundary(p.live)! } : {}),
    };
    return { project: p.client, client: { in: portfolioNames(p.client), mode: "insensitive" as const }, dates };
  });
  const ticketScopes: Prisma.TicketWhereInput[] = scopes.map(({ client, dates }) => ({ client, createdDate: dates }));
  if (projects.length) ticketScopes.push({...matrixScope,createdDate:{gte:OPERATIONAL_SCOPE_START}});
  const coop = scopes.find(scope => scope.project === COOPERMUTUM);
  if (coop) ticketScopes.push({ ...coopermutumSubjectScope(), createdDate: coop.dates });
  const taskScopes: Prisma.AzureWorkItemWhereInput[] = scopes.map(({ client, dates, project }) => ({
    azureCreatedAt: dates,
    OR: [
      { client },
      ...client.in.map(name => ({ participantClients: { contains: name, mode: "insensitive" as const } })),
      ...(project === COOPERMUTUM ? [{ client: { in: SIAGRI_ORGANIZATIONS, mode: "insensitive" as const } }] : []),
    ],
  }));
  const where: Prisma.TicketWhereInput = { ticketType: 2, isDeleted: false, OR: ticketScopes };
  const orderBy = { createdDate: "desc" as const };
  async function fetchTickets(): Promise<Row[]> {
    if (!projects.length) return [];
    if (!light) return prisma.ticket.findMany({ where, orderBy, select: ticketSelect });
    const rows = await prisma.ticket.findMany({
      where, orderBy, select: { ...ticketSelect, actions: false, ownerHistories: false },
    });
    return rows.map(row => ({ ...row, actions: [], ownerHistories: [] }));
  }
  const [rows,users] = await Promise.all([fetchTickets(),team]);
  const emails = users.some(m=>m.email) ? await authorEmails(rows) : undefined;
  const matrix = await routeMatrix(rows,emails);
  const unlinked = matrix.filter(m=>!m.client).map(({row,author})=>({row,author}));
  const now = new Date();
  const tickets = projectTickets(rows, reporting, users, production, now,emails);
  // Sem cliente no Azure, exigir um vínculo explícito com a carteira antes de devolver qualquer dado.
  if (tickets.length) taskScopes.push({
    azureCreatedAt: { gte: OPERATIONAL_SCOPE_START },
    AND: [{ OR: [{ client: null }, { client: "" }, {client:matrixScope.client}] }, { OR: [
      { id: { in: tickets.flatMap(t => t.taskNumber ? [t.taskNumber] : []) } },
      { movideskTicket: { in: tickets.map(t => t.id) } },
      { participantMovideskTickets: { not: null } },
    ] }],
  });
  const items = projects.length ? await prisma.azureWorkItem.findMany({
    where: { workItemType: { in: Object.values(AZURE_PRODUCTIVITY_TYPES), mode: "insensitive" }, OR: taskScopes },
    select: taskSelect, orderBy: { azureCreatedAt: "desc" },
  }) : [];
  const tasks = linkProjectTasks(items, tickets, reporting, production);
  return {rows,items,tickets,tasks,now,unlinked};
}

// Aberturas por consultor na carteira de produção são opcionais. Não incluir as tarefas ou o
// backlog de produção nos indicadores, avisos de versão e resumos dos projetos em implantação.
export async function productionOpenings(user:Access, config:Portfolio, since:Date) {
  if(!user.permissions?.includes("implementation-production"))return [];
  const projects = [...config.projects,...productionPortfolio(config,user)];
  const active = projects.filter(p=>p.live||p.productionOnly);
  if(!active.length)return [];
  const [all,rows]=await Promise.all([members(),prisma.ticket.findMany({
    where:{ticketType:2,isDeleted:false,createdDate:{gte:since},OR:[
      {client:{in:active.flatMap(p=>portfolioNames(p.client)),mode:"insensitive"}},
      matrixScope, ...(active.some(p=>p.client===COOPERMUTUM)?[coopermutumSubjectScope()]:[]),
    ]},
    select:{...ticketSelect,actions:false,ownerHistories:false},orderBy:{createdDate:"desc"},
  })]);
  const portfolio={...config,projects};
  const users=reportingMembers(all,portfolio,config.roster,false,true);
  const emails = users.some(m=>m.email) ? await authorEmails(rows) : undefined;
  await routeMatrix(rows,emails);
  const dates=new Map(rows.map(r=>[r.movideskId,r.createdDate]));
  return projectTickets(rows.map(t=>({...t,actions:[],ownerHistories:[]})),portfolio,users,true,new Date(),emails)
    .filter(t=>t.phase==="production" && t.creators.length)
    .map(t=>({id:t.id,client:t.client,subject:t.subject,author:t.createdBy,date:dates.get(t.id)!}));
}

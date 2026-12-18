import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { canBrowseImplementation, editPortfolio, initialPortfolio, restorePortfolio, phaseAt, reject, scoped, visiblePortfolio, type Access, type Portfolio } from "../domain/Implementation";
import { COOPERMUTUM, coopermutumSubjectScope, isCoopermutumSubject, applyProjectScope, isSimerOperationalTeam, OPERATIONAL_SCOPE_START, portfolioNames, resolveSimerClient, SIMER_EXCLUDED_PRODUCTS } from "../domain/OperationalScope";
import { AZURE_PRODUCTIVITY_TYPES } from "../domain/AzureProductivityRules";
import { normalizeOperationalText as norm } from "../domain/OperationalLifecycleRules";
import { hasQualityField, qualityTaskActive, qualityTicketFinalized, qualityTicketOpen } from "../domain/OperationalQualityEvidence";
import { classifyLeadershipSla } from "../domain/TechnicalLeadershipRules";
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
const members = () => prisma.user.findMany({
  where: { active: true, approvalStatus: "APPROVED" }, select: { id: true, name: true, movideskOwnerName: true },
  orderBy: { name: "asc" },
});
export async function savePortfolio(user: Access, input: Portfolio) {
  const admin = user.role === "ADMIN";
  if (!admin && !user.permissions?.includes("implementation-lead")) reject("Acesso somente para leitura.", 403);
  const { config, row } = await readPortfolio();
  const next = editPortfolio(config, input, admin, (await members()).map(m => m.id));
  const data = { value: JSON.stringify(next), encrypted: false, updatedById: user.userId };
  const conflict = () => reject("Alteração simultânea. Atualize a página.", 409);
  if (row) {
    const result = await prisma.systemSetting.updateMany({ where: { key, value: row.value }, data });
    if (!result.count) conflict();
  } else {
    try { await prisma.systemSetting.create({ data: { key, ...data } }); }
    catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") conflict();
      throw e;
    }
  }
  apply(next);
}

const ticketSelect = {
  movideskId: true, ticketType: true, client: true, subject: true, owner: true, ownerTeam: true, createdBy: true,
  category: true, cause: true, service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
  status: true, baseStatus: true, urgency: true, createdDate: true, resolvedDate: true, closedDate: true,
  dueDate: true, slaSolutionDueDate: true, slaPaused: true, solutionSlaIndicator: true, taskNumber: true,
  ownerHistories: { select: { ownerName: true, ownerTeam: true } },
  actions: { where: { isDeleted: false }, select: { createdByName: true } },
} satisfies Prisma.TicketSelect;
type Row = Prisma.TicketGetPayload<{select: typeof ticketSelect}>;
type Member = { id: number; name: string; movideskOwnerName: string | null };
const nameKey = (v?: string | null) => norm(v).replace(/\s+/g, " ");
export function projectTickets(rows: Row[], config: Portfolio, users: Member[], production: boolean, now: Date) {
  const teams = new Set(config.teams.map(nameKey));
  const projects = new Map(config.projects.map(p => [p.client, p]));
  const names = users.filter(m => config.projects.some(p => p.consultants.includes(m.id) || p.lead === m.id))
    .map(m => ({ id: m.id, key: nameKey(m.movideskOwnerName || m.name) }));
  return rows.flatMap(t => {
    const byTitle = t.ticketType === 2 && isCoopermutumSubject(t.client, t.subject);
    const project = projects.get(byTitle ? COOPERMUTUM : resolveSimerClient(t.client) ?? "");
    if (!project) return [];
    const phase = phaseAt(project, t.createdDate);
    if (!phase || (phase === "production" && !production)) return [];
    const product = [t.service, t.serviceFirstLevel, t.serviceSecondLevel, t.serviceThirdLevel, t.ownerTeam].map(nameKey).join(" ");
    const evidence = byTitle ? product + " " + nameKey(t.subject) : product;
    if (/\bagrosys\b/.test(evidence) || SIMER_EXCLUDED_PRODUCTS.some(p => evidence.includes(norm(p)))) return [];
    if (!byTitle && !/\bsimer\b/.test(product)) return [];
    const participants = new Set([t.owner, t.createdBy, ...t.ownerHistories.map(o => o.ownerName), ...t.actions.map(a => a.createdByName)].map(nameKey));
    const people = names.filter(m => (project.consultants.includes(m.id) || project.lead === m.id) && m.key && participants.has(m.key));
    const currentTeam = teams.has(nameKey(t.ownerTeam));
    const team = currentTeam || people.length > 0 || t.ownerHistories.some(o => teams.has(nameKey(o.ownerTeam)));
    const support = !currentTeam && (isSimerOperationalTeam(t.ownerTeam) || /\bsuporte\b/.test(norm(t.ownerTeam)));
    const open = qualityTicketOpen(t);
    const solved = qualityTicketFinalized(t);
    const completed = solved ? t.resolvedDate ?? t.closedDate : null;
    const due = t.slaSolutionDueDate ?? t.dueDate;
    const missing = [
      !t.owner?.trim() && "Responsável", !hasQualityField(t.category, "category") && "Categoria",
      solved && !hasQualityField(t.cause, "cause") && "Causa", solved && !completed && "Data da solução",
    ].filter(Boolean);
    return [{
      id: t.movideskId, client: project.client, sourceClient: byTitle ? t.client : null, subject: t.subject, owner: t.owner, squad: t.ownerTeam,
      phase, team, currentTeam, support, participants: people.map(m => m.id),
      assigned: people.filter(m => m.key === nameKey(t.owner)).map(m => m.id),
      status: t.status, urgency: t.urgency, category: t.category, open, solved, missing,
      critical: open && /^(critic[ao]|critical)$/.test(norm(t.urgency)),
      created: coordinationDayKey(t.createdDate), completed: completed && coordinationDayKey(completed),
      hours: completed && completed >= t.createdDate ? (completed.getTime() - t.createdDate.getTime()) / 3600000 : null,
      sla: !solved ? "unmeasured" : /\bnao (foi )?cumprid/.test(norm(t.solutionSlaIndicator)) ? "outside" : classifyLeadershipSla(t.solutionSlaIndicator),
      due, paused: Boolean(t.slaPaused), overdue: Boolean(open && due && !t.slaPaused && due < now),
      taskNumber: t.taskNumber, tasks: [] as number[], development: false,
    }];
  });
}

const taskSelect = {
  id: true, client: true, title: true, state: true, workItemType: true, assignedToName: true, deliveredVersion: true,
  areaPath: true, blockedProcess: true, movideskTicket: true, participantMovideskTickets: true, azureCreatedAt: true,
} satisfies Prisma.AzureWorkItemSelect;
type Task = Prisma.AzureWorkItemGetPayload<{select: typeof taskSelect}>;
export function linkProjectTasks(items: Task[], tickets: ReturnType<typeof projectTickets>, config: Portfolio, production: boolean) {
  const byId = new Map(tickets.map(t => [t.id, t]));
  const direct = new Map<number, number[]>();
  for (const t of tickets) if (t.taskNumber) direct.set(t.taskNumber, [...direct.get(t.taskNumber) ?? [], t.id]);
  return items.flatMap(item => {
    const client = resolveSimerClient(item.client);
    const p = config.projects.find(project => project.client === client);
    if (!p || !item.azureCreatedAt || /\bagrosys\b/.test(norm(item.areaPath))) return [];
    const phase = phaseAt(p, item.azureCreatedAt);
    if (!phase || (phase === "production" && !production)) return [];
    const ids = new Set([...(direct.get(item.id) ?? []), item.movideskTicket,
      ...(item.participantMovideskTickets?.match(/\d+/g) ?? []).map(Number)]);
    const active = qualityTaskActive(item.state);
    const linked: number[] = [];
    for (const id of ids) {
      const t = id && byId.get(id);
      if (!t || t.client !== client) continue;
      linked.push(t.id);
      t.tasks.push(item.id);
      if (active) t.development = true;
    }
    return [{ id: item.id, client: p.client, phase, created: coordinationDayKey(item.azureCreatedAt), active,
      title: item.title, type: item.workItemType, state: item.state, owner: item.assignedToName,
      version: item.deliveredVersion, blocked: active && item.blockedProcess === true, linked }];
  });
}

export async function implementationView(user: Access) {
  const admin = user.role === "ADMIN";
  if (!canBrowseImplementation(user) && !scoped(user)) reject("Perfil sem acesso à Central de Implantação.", 403);
  const { config } = await readPortfolio();
  const allowed = visiblePortfolio(config, user);
  const { projects } = allowed;
  const production = admin || user.permissions?.includes("implementation-production") === true;
  const scopes = projects.map(p => {
    const start = coordinationDateBoundary(p.start);
    const dates = {
      gte: start && start > OPERATIONAL_SCOPE_START ? start : OPERATIONAL_SCOPE_START,
      ...(!production && p.live ? { lt: coordinationDateBoundary(p.live)! } : {}),
    };
    return { project: p.client, client: { in: portfolioNames(p.client), mode: "insensitive" as const }, dates };
  });
  const ticketScopes: Prisma.TicketWhereInput[] = scopes.map(({ client, dates }) => ({ client, createdDate: dates }));
  const coop = scopes.find(scope => scope.project === COOPERMUTUM);
  if (coop) ticketScopes.push({ ...coopermutumSubjectScope(), createdDate: coop.dates });
  const [all, rows, items] = await Promise.all([
    members(),
    projects.length ? prisma.ticket.findMany({
      where: { ticketType: 2, isDeleted: false,
        OR: ticketScopes },
      select: ticketSelect, orderBy: { createdDate: "desc" },
    }) : [],
    projects.length ? prisma.azureWorkItem.findMany({
      where: { workItemType: { in: Object.values(AZURE_PRODUCTIVITY_TYPES), mode: "insensitive" },
        OR: scopes.map(({ client, dates }) => ({ client, azureCreatedAt: dates })) },
      select: taskSelect, orderBy: { azureCreatedAt: "desc" },
    }) : [],
  ]);
  const now = new Date();
  const users = all.filter(m => admin || projects.some(p => p.lead === m.id || p.consultants.includes(m.id)));
  const tickets = projectTickets(rows, allowed, users, production, now);
  const tasks = linkProjectTasks(items, tickets, allowed, production);
  return { config: allowed, users, tickets, tasks, production, today: coordinationDayKey(now), asOf: now };
}

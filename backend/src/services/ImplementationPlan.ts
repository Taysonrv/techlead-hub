import { publishChanges } from "../jobs/ImplementationLive";
import { BASELINE_COMPLETED_ACTION, INCREMENTAL_COMPLETED_ACTION } from "./MovideskService";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { coordinationDayKey, coordinationDateBoundary } from "../domain/CoordinationPeriod";
import { canBrowseImplementation, reject, type Access } from "../domain/Implementation";
import { implementationView, readPortfolio } from "./ImplementationService";

type View = Awaited<ReturnType<typeof implementationView>>;
type Change = { at: string; by: number; owner: string; due: string; status: string; title: string };
export type Commitment = {
  id: string; kind: "action" | "delivery"; client: string; ticket: number | null; task: number | null;
  version: string; changes: Change[];
};
export const defaults = { idleHours: 48, slaHours: 4, criticalDays: 3, warningDays: 15, staleMinutes: 120, deadlineWeight: 2, impactWeight: 4, dependencyWeight: 1, criticalScore: 4 };
export const readinessKeys=["migration","balance","integration","settings","training","issues","version","approval","handover"];
type Readiness={client:string;checked:string[];by:number;at:string};
export type Plan = { readiness?:Readiness[]; revision: string; rules: typeof defaults; entries: Commitment[] };
const key = "implementation.plan.v1";
const canWrite = (u: Access) => u.role === "ADMIN" || (u.permissions?.includes("implementation-lead") && !u.permissions.includes("implementation-consultant"));
export async function readPlan() {
  const previous = (await prisma.systemSetting.findUnique({ where: { key }, select: { value: true } }))?.value;
  const plan: Plan = previous ? JSON.parse(previous) : { revision: "0", rules: defaults, entries: [] };
  plan.rules={...defaults,...plan.rules};
  return { plan, previous };
}
const field = (raw: unknown, limit: number) => {
  if (typeof raw !== "string" || !raw.trim() || raw.length > limit) reject("Confira os campos obrigatórios e o tamanho dos textos.");
  return raw.trim();
};
export function checkedRules(rules: typeof defaults) {
  const values = { ...defaults };
  for (const k of Object.keys(values) as (keyof typeof defaults)[]) {
    const v = rules?.[k];
    if (!Number.isInteger(v) || v < 1 || v > (k === "staleMinutes" ? 1440 : k.endsWith("Days") ? 90 : 720))
      reject("Confira os limites dos prazos e pesos de risco.");
    values[k] = v;
  }
  if (values.criticalDays > values.warningDays) reject("A janela crítica deve ser menor ou igual à de atenção.");
  return values;
}

export function changePlan(plan: Plan, user: Access, input: Record<string, unknown>, view: View, now = new Date()): Plan {
  if (!canWrite(user)) reject("Somente a liderança e a administração podem editar o plano.", 403);
  if (input?.revision !== plan.revision || input.portfolioRevision !== view.config.revision)
    reject("O plano ou a carteira mudou. Atualize a Central antes de salvar.", 409);
  const next = { ...plan, revision: randomUUID() };
  if (input.kind === "rules") {
    const rules = input.rules as typeof defaults;
    return { ...next, rules: checkedRules(rules) };
  }
  const { kind } = input;
  if (kind==="readiness") {
    const client=field(input.client,200);
    const project=view.config.projects.find(p=>p.client===client);
    if(!project || project.pending || project.live) reject("Projeto indisponível para a preparação da virada.",403);
    const checks=input.checked;
    if(!Array.isArray(checks) || checks.length>readinessKeys.length || checks.some(k=>!readinessKeys.includes(k)))
      return reject("Checklist inválido.");
    const item={client,checked:[...new Set<string>(checks)],by:user.userId,at:now.toISOString()};
    return {...next,readiness:[...(plan.readiness??[]).filter(e=>e.client!==client),item]};
  }
  if (kind !== "action" && kind !== "delivery") reject("Tipo de registro inválido.");
  const client = field(input.client, 200);
  if (!view.config.projects.some(p => p.client === client && !p.pending)) reject("Projeto indisponível.", 403);
  const id = (value: unknown) => value == null ? null : typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : reject("Vínculo inválido.");
  const ticket = id(input.ticket), task = id(input.task);
  const tickets = view.tickets.filter(t => t.client === client && t.phase === "implementation" && (!ticket || t.id === ticket));
  if (ticket && !tickets.length) reject("Atendimento fora deste projeto.");
  const direct = view.tasks.find(t => t.client === client && t.phase === "implementation" && t.id === task);
  const link = tickets.flatMap(t => t.taskLinks).find(t => t.id === task);
  if (task && !link && (!direct || ticket)) reject("Tarefa fora do vínculo autorizado.");
  const version = kind === "delivery" ? (direct?.version || link?.version || "") : "";
  if (kind === "delivery" && (!task || !version || input.version !== version)) reject("Atualize os dados e confira a versão da entrega.");
  const existing = plan.entries.find(e => kind === "delivery"
    ? e.kind === kind && e.client === client && e.task === task && e.version === version
    : e.kind === kind && e.id === input.id);
  if (input.id && (!existing || existing.id !== input.id || existing.client !== client)) reject("Registro indisponível.", 409);
  if (existing && (existing.task !== task || existing.ticket !== ticket)) reject("O vínculo original deve ser preservado.");
  const status = field(input.status, 40);
  const options = kind === "delivery" ? ["Em homologação", "Homologada", "Validada pelo cliente", "Reprovada"] :
    ["Pendente", "Em andamento", "Bloqueada", "Concluída", "Cancelada"];
  if (!options.includes(status)) reject("Situação inválida.");
  const due = field(input.due, 10);
  if (!coordinationDateBoundary(due)) reject("Data inválida.");
  const change = { at: now.toISOString(), by: user.userId, status, due, owner: field(input.owner, 120), title: field(input.title, 500) };
  const entry: Commitment = { id: existing?.id ?? randomUUID(), kind, client, ticket, task, version, changes: [...(existing?.changes ?? []), change] };
  return { ...next, entries: [entry, ...plan.entries.filter(e => e.id !== entry.id)] };
}

export async function savePlan(user: Access, input: Record<string, unknown>) {
  if (!canWrite(user)) reject("Perfil sem permissão para modificar o plano.", 403);
  const [{ plan, previous }, view] = await Promise.all([readPlan(), implementationView(user)]);
  const updated = changePlan(plan, user, input, view);
  await persistPlan(prisma, user, updated, previous);
  publishChanges();
}

export async function persistPlan(db: Prisma.TransactionClient, user: Access, updated: Plan, previous?: string) {
  const data = { value: JSON.stringify(updated), updatedById: user.userId, encrypted: false };
  if (previous) {
    if ((await db.systemSetting.updateMany({ where: { key, value: previous }, data })).count === 1) return;
  } else {
    try { await db.systemSetting.create({ data: { key, ...data } }); return; }
    catch (e) { if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; }
  }
  reject("Outro usuário atualizou o plano. Recarregue a Central.", 409);
}

export async function monitoring(user: Access) {
  const manager = canWrite(user) || canBrowseImplementation(user);
  if (!manager && !user.permissions?.includes("implementation-consultant")) reject("Sem acesso.", 403);
  const [stored, movidesk, azure, cycle, portfolio, failedSync, failedImport, failedAzure] = await Promise.all([
    manager ? readPlan() : null,
    prisma.importRun.findFirst({ where: { source: "MOVIDESK_API", status: "SUCCESS", finishedAt: { not: null } },
      select: { finishedAt: true }, orderBy: { finishedAt: "desc" } }),
    prisma.azureSyncRun.findFirst({ where: { status: "SUCCESS", finishedAt: { not: null } },
      select: { finishedAt: true }, orderBy: { finishedAt: "desc" } }),
    // Uma consulta incremental sem chamados novos também é um ciclo bem-sucedido.
    prisma.auditLog.findFirst({where:{action:{in:[BASELINE_COMPLETED_ACTION,INCREMENTAL_COMPLETED_ACTION]}},
      orderBy:{createdAt:"desc"},select:{createdAt:true}}),
    readPortfolio(),
    manager ? prisma.auditLog.findFirst({where:{action:{in:["MOVIDESK_SYNC_FAILED","MOVIDESK_BASELINE_FAILED"]}},
      orderBy:{createdAt:"desc"},select:{createdAt:true}}) : null,
    manager ? prisma.importRun.findFirst({where:{source:"MOVIDESK_API",status:{in:["ERROR","PARTIAL"]}},
      orderBy:{id:"desc"},select:{startedAt:true,errorRows:true}}) : null,
    manager ? prisma.azureSyncRun.findFirst({where:{status:{in:["ERROR","PARTIAL"]}},
      orderBy:{id:"desc"},select:{startedAt:true,errorItems:true}}) : null,
  ]);
  const latest=cycle?.createdAt ?? movidesk?.finishedAt ?? null;
  const moviFailure=failedSync && (!failedImport || failedSync.createdAt>failedImport.startedAt)
    ? {at:failedSync.createdAt,errors:null} : failedImport && {at:failedImport.startedAt,errors:failedImport.errorRows};
  const issues=[
    ...(moviFailure && (!latest || moviFailure.at>latest)
      ? [{source:"Movidesk",...moviFailure}]:[]),
    ...(failedAzure && (!azure?.finishedAt || failedAzure.startedAt>azure.finishedAt)
      ? [{source:"Azure",at:failedAzure.startedAt,errors:failedAzure.errorItems}]:[]),
  ];
  const asOf=new Date();
  return { issues,asOf,today:coordinationDayKey(asOf), portfolioRevision:portfolio.config.revision, plan: stored?.plan ?? null, movidesk: latest, azure: azure?.finishedAt ?? null };
}

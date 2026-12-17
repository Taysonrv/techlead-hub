import { randomUUID } from "node:crypto";
import { coordinationDateBoundary, coordinationDayKey } from "./CoordinationPeriod";
import { COMAG_PRODUCTION_START, IMPLEMENTATION_CLIENTS, resolveSimerClient } from "./OperationalScope";

export type Access = { role: string; permissions: string[] | null; userId: number };
export const roles = ["implementation-lead", "implementation-consultant"];
export const extras = ["implementation-production", "knowledge"];
export function scoped(user: Pick<Access, "role" | "permissions">) {
  return user.role !== "ADMIN" && user.permissions?.some(p => roles.includes(p)) === true;
}
export function validProfile(p: string[]) {
  const profiles = p.filter(key => roles.includes(key));
  if (!profiles.length) return !p.includes(extras[0]!);
  return profiles.length === 1 && p.every(key => roles.includes(key) || extras.includes(key));
}
export const stages = ["Não informada", "Planejamento", "Parametrização", "Treinamento", "Homologação", "Virada", "Acompanhamento"];
export type Project = {
  client: string; lead: number | null; consultants: number[]; start: string; forecast: string;
  live: string; stage: string; progress: number | null; blocker: string; notes: string;
};
export type Portfolio = { revision: string; teams: string[]; projects: Project[] };
export const comagClient = resolveSimerClient("COMAG")!;
export function initialPortfolio(): Portfolio {
  return { revision: "0", teams: [], projects: [...IMPLEMENTATION_CLIENTS, comagClient].map(client => ({
    client, lead: null, consultants: [], start: "", forecast: "",
    live: client === comagClient ? coordinationDayKey(COMAG_PRODUCTION_START) : "",
    stage: stages[0]!, progress: null, blocker: "", notes: "",
  })) };
}
export function visibleProjects(config: Portfolio, user: Access) {
  if (user.role === "ADMIN" || user.permissions?.includes(roles[0]!)) return config.projects;
  return user.permissions?.includes(roles[1]!) ? config.projects.filter(p => p.consultants.includes(user.userId)) : [];
}
export function reject(message: string, statusCode = 400): never {
  throw Object.assign(new Error(message), { statusCode });
}
function clean(v: unknown, size: number) {
  if (typeof v !== "string" || v.length > size || v.includes("\0")) reject("Texto inválido ou muito longo.");
  return v.trim();
}
export function editPortfolio(previous: Portfolio, input: Portfolio, admin: boolean, users: number[], now = new Date()): Portfolio {
  if (input?.revision !== previous.revision) reject("A carteira mudou. Atualize a página antes de salvar.", 409);
  if (!Array.isArray(input.projects) || input.projects.length > 100 || !Array.isArray(input.teams) || input.teams.length > 80)
    reject("Confira a lista de projetos e equipes.");
  const byClient = new Map(previous.projects.map(p => [p.client, p]));
  const seen = new Set<string>();
  const projects = input.projects.map(raw => {
    const client = clean(raw?.client, 200);
    const prior = byClient.get(client);
    if (!admin && !prior) reject("Somente a administração pode alterar a carteira.", 403);
    const identity = client.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (identity.length < 3 || seen.has(identity) || (!prior && (resolveSimerClient(client) || /^SIAGRI SISTEMAS/i.test(client))))
      reject("Organização inválida, duplicada ou já cadastrada no SIMER.");
    seen.add(identity);
    const { lead, consultants, live, start } = admin ? raw : prior!;
    if (!Array.isArray(consultants) || consultants.some(id => !users.includes(id) && !prior?.consultants.includes(id))
      || (lead !== null && !users.includes(lead) && prior?.lead !== lead)) reject("Selecione usuários válidos.");
    const { forecast, stage, progress } = raw;
    if (![start, forecast, live].every(v => v === "" || (typeof v === "string" && coordinationDateBoundary(v)))
      || (start && ((forecast && forecast < start) || (live && live < start))) || live > coordinationDayKey(now)
      || (client === comagClient && live !== prior?.live)) reject("Confira as datas. A entrada efetiva não pode ser futura e a virada da COMAG é fixa.");
    if (!stages.includes(stage) || (progress !== null && (!Number.isInteger(progress) || progress < 0 || progress > 100)))
      reject("Confira a etapa e o percentual de conclusão.");
    return { client, lead, consultants: [...new Set(consultants)], start, forecast, live, stage, progress,
      blocker: clean(raw.blocker, 500), notes: clean(raw.notes, 1500) };
  });
  if (previous.projects.some(p => !projects.some(item => item.client === p.client))) reject("Projetos históricos devem ser preservados.");
  const teams = admin ? [...new Set(input.teams.map(v => clean(v, 160)).filter(Boolean))] : previous.teams;
  return { revision: randomUUID(), teams, projects };
}
export function phaseAt(project: Project, date: Date) {
  if (project.start && date < coordinationDateBoundary(project.start)!) return null;
  return project.live && date >= coordinationDateBoundary(project.live)! ? "production" : "implementation";
}

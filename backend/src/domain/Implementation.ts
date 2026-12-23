import { checkedJourney, type Journey } from "./ProjectJourney";
import { randomUUID } from "node:crypto";
import { coordinationDateBoundary, coordinationDayKey } from "./CoordinationPeriod";
import { COMAG_PRODUCTION_START, COOPERMUTUM, DEX_SEEDS, PRODUCTION_CLIENTS, IMPLEMENTATION_CLIENTS, resolveSimerClient } from "./OperationalScope";

export type Access = { role: string; permissions: string[] | null; userId: number };
export const roles = ["implementation-lead", "implementation-consultant"];
export const extras = ["implementation-production", "knowledge"];
export function scoped(user: Pick<Access, "role" | "permissions">) {
  return user.role !== "ADMIN" && user.permissions?.some(p => roles.includes(p)) === true;
}
// A coordenação do Suporte pode consultar a carteira sem abandonar as rotinas
// atuais. O perfil dedicado de consultor continua limitado aos projetos vinculados.
export function canBrowseImplementation(user: Pick<Access, "role" | "permissions">) {
  return user.role === "ADMIN" || (user.role === "COORDENADOR" && !scoped(user));
}
export function canConfigureImplementation(user: Access) {
  return canBrowseImplementation(user) || (user.permissions?.includes("implementation-lead") === true &&
    !user.permissions.includes("implementation-consultant"));
}
function fullPortfolio(user: Access) {
  return canBrowseImplementation(user) || user.permissions?.includes("implementation-lead") === true;
}
export function validProfile(p: string[]) {
  const profiles = p.filter(key => roles.includes(key));
  if (!profiles.length) return !p.includes(extras[0]!);
  return profiles.length === 1 && p.every(key => roles.includes(key) || extras.includes(key));
}
export const stages = ["Não informada", "Contrato", "Handoff", "Kickoff", "Planejamento", "Levantamento", "Parametrização", "Migração de dados", "Treinamento", "Homologação", "Virada", "Acompanhamento", "Transição ao suporte", "Encerrado"];
export type Project = {
  journey?: Journey;
  consultantNames?: string[];
  forecastChange?: { at: string; previous: string }; pending?: boolean; productionOnly?: boolean;
  client: string; lead: number | null; consultants: number[]; start: string; forecast: string;
  live: string; stage: string; progress: number | null; blocker: string; notes: string;
};
export type GoLive = {
  projeto: string; produto: string; previsao: string; chegada: string; modalidade: string;
  consultores: string; apoio: string; importacao: string; vinculo: string;
};
export type RosterEntry = { name: string; email: string; client: string; goLive: boolean; owner: string };
export const defaultTopics = { operation: true, updated: true, completed: true, versions: true };
export type Portfolio = { alertTopics?: typeof defaultTopics; recipientId?: number | null; alertsSince?: string; roster?: RosterEntry[]; revision: string; teams: string[]; projects: Project[]; schedule?: GoLive[] };
export const comagClient = resolveSimerClient("COMAG")!;
function blankProject(client: string): Project {
  return {
    client, ...(resolveSimerClient("COOAZUL") === client ? { pending: true } : {}), lead: null, consultants: [], start: "", forecast: "",
    live: client === comagClient ? coordinationDayKey(COMAG_PRODUCTION_START) : "",
    stage: stages[0]!, progress: null, blocker: "", notes: "",
  };
}
export function initialPortfolio(): Portfolio {
  return { revision: "0", teams: [], projects: [...IMPLEMENTATION_CLIENTS, comagClient].map(blankProject) };
}

// Compatibilidade com carteiras já salvas. A leitura não escreve no banco.
// Um cadastro manual existente conserva seus vínculos, datas e observações.
export function restorePortfolio(config: Portfolio): Portfolio {
  const migrated = restoreProject(restoreProject(config, COOPERMUTUM), DEX_SEEDS);
  const prior = migrated.projects.find(p => p.client === resolveSimerClient("COOAZUL"));
  if (!prior || prior.pending !== undefined || prior.live) return migrated;
  return { ...migrated, projects: migrated.projects.map(p => p === prior ? { ...p, pending: true } : p) };
}

// Estes clientes são apenas uma projeção de leitura e não alteram o cadastro nem a data de virada.
export function productionPortfolio(config: Portfolio, user: Access) {
  if (user.role !== "ADMIN" && !(user.permissions?.includes("implementation-lead") &&
      user.permissions.includes("implementation-production"))) return [];
  return PRODUCTION_CLIENTS.filter(client => !config.projects.some(p => p.client === client))
    .map(client => ({ ...blankProject(client), productionOnly: true, stage: "Produção" }));
}

function restoreProject(config: Portfolio, canonical: string): Portfolio {
  const matches = config.projects.filter(p => resolveSimerClient(p.client) === canonical);
  if (matches.length > 1) return config; // nunca mesclar permissões de dois projetos
  const prior = matches[0];
  if (prior?.client === canonical) return config;
  const project = prior ? { ...prior, client: canonical } : blankProject(canonical);
  const schedule = (config.schedule ?? []).map(a => canonical === DEX_SEEDS && a.produto === "A confirmar" &&
    resolveSimerClient(a.projeto) === canonical && !config.schedule?.some(r => r.produto === "SIMER" && resolveSimerClient(r.projeto) === canonical)
      ? { ...a, produto: "SIMER" } : a);
  const rows = schedule.filter(a => a.produto === "SIMER" && resolveSimerClient(a.projeto) === canonical);
  const linked = schedule.find(a => a.produto === "SIMER" && resolveSimerClient(a.vinculo) === canonical);
  const allocation = linked ?? (rows.length === 1 && !rows[0]?.vinculo ? rows[0] : undefined);
  if (allocation && !project.live && !project.forecast) {
    const date = allocation.previsao.split("/").reverse().join("-");
    if (coordinationDateBoundary(date) && (!project.start || date >= project.start)) project.forecast = date;
  }
  return {
    ...config,
    projects: prior ? config.projects.map(p => p === prior ? project : p) : [...config.projects, project],
    schedule: schedule.map(a => a === allocation ? { ...a, vinculo: canonical } : a),
  };
}
export function visibleProjects(config: Portfolio, user: Access) {
  if (fullPortfolio(user)) return config.projects;
  return user.permissions?.includes(roles[1]!) ? config.projects.filter(p => p.consultants.includes(user.userId)) : [];
}
export function reject(message: string, statusCode = 400): never {
  throw Object.assign(new Error(message), { statusCode });
}
function clean(v: unknown, size: number) {
  if (typeof v !== "string" || v.length > size || v.includes("\0")) reject("Texto inválido ou muito longo.");
  return v.trim();
}
// A partial date is a label only. Never use the current year to infer a cutover.
function scheduleDate(value: unknown) {
  const label = clean(value, 10);
  if (!label) return "";
  const match = /^(\d{2})\/(\d{2})(?:\/(\d{4}))?$/.exec(label);
  if (!match || !coordinationDateBoundary(`${match[3] || "2000"}-${match[2]}-${match[1]}`))
    reject("Use uma data válida em DD/MM ou DD/MM/AAAA.");
  return label;
}
function cleanSchedule(rows: GoLive[], projects: Project[]) {
  if (!Array.isArray(rows) || rows.length > 100) reject("A escala aceita até 100 alocações.");
  const identities = new Set<string>();
  const linked = new Set<string>();
  return rows.map(row => {
    const projeto = clean(row?.projeto, 160);
    const produto = clean(row.produto, 30);
    const modalidade = clean(row.modalidade, 30);
    const vinculo = clean(row.vinculo, 200);
    if (!projeto || !["SIMER", "AGROSYS", "A confirmar"].includes(produto)
      || !["Presencial", "Remoto", "Híbrido", "A confirmar"].includes(modalidade))
      reject("Confira o projeto, o produto e a modalidade da escala.");
    const key = JSON.stringify([projeto.toLocaleUpperCase("pt-BR"), produto]);
    if (identities.has(key) || (vinculo && linked.has(vinculo))) reject("Projeto ou vínculo duplicado na escala.");
    identities.add(key);
    if (vinculo) {
      if (produto !== "SIMER" || !projects.some(p => p.client === vinculo)) reject("Vincule apenas projetos SIMER da carteira.");
      linked.add(vinculo);
    }
    return { projeto, produto, modalidade, vinculo,
      previsao: scheduleDate(row.previsao), chegada: scheduleDate(row.chegada),
      consultores: clean(row.consultores, 400), apoio: clean(row.apoio, 400), importacao: clean(row.importacao, 400) };
  });
}

export function visiblePortfolio(config: Portfolio, user: Access): Portfolio {
  const full = fullPortfolio(user);
  const projects = visibleProjects(config, user).map(project => {
    if (full) return project;
    const { journey: _private, ...operational } = project;
    return operational;
  });
  const schedule = (config.schedule ?? []).filter(row => full ||
    (row.produto === "SIMER" && projects.some(p => p.client === row.vinculo)));
  const { roster, recipientId, alertsSince, alertTopics, ...publicConfig } = config;
  return { ...publicConfig, projects, schedule, ...(user.role === "ADMIN" ? { recipientId: recipientId ?? null, ...(roster ? { roster } : {}) } : {}) };
}

function cleanRoster(rows: RosterEntry[], projects: Project[]) {
  if (!Array.isArray(rows) || rows.length > 200) reject("Confira a equipe de implantação.");
  const seen = new Set<string>();
  return rows.map(r => {
    const email = clean(r?.email, 254).toLowerCase();
    const name = clean(r.name, 160);
    const owner = clean(r.owner ?? "", 200);
    const client = clean(r.client, 200);
    const identity = email || name.toLowerCase();
    if (!name || seen.has(identity) || typeof r.goLive !== "boolean" ||
        (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
        (client && !projects.some(p => p.client === client))) reject("Confira nomes, e-mails, projetos e duplicidades na equipe.");
    seen.add(identity);
    return { name, email, client, goLive: r.goLive, owner };
  });
}

export type SettingsInput = {
  revision: string; teams: string[]; roster?: RosterEntry[]; recipientId: number | null;
  enabled: boolean; topics: typeof defaultTopics; enableLead?: {id: number; version: string};
};

// Somente os campos da rotina podem mudar por esta via. Nenhum projeto ou acesso é copiado do pedido.
export function editSettings(config: Portfolio, input: SettingsInput, now = new Date()): Portfolio {
  if (input?.revision !== config.revision) reject("A carteira mudou. Recarregue as configurações.", 409);
  if (!Array.isArray(input.teams) || input.teams.length > 80) reject("Confira as equipes no Movidesk.");
  const { recipientId, enabled } = input;
  if (typeof enabled !== "boolean" || (recipientId !== null && (!Number.isSafeInteger(recipientId) || recipientId <= 0))
      || (enabled && !recipientId)) reject("Selecione a liderança que receberá os alertas.");
  const alertTopics = { ...defaultTopics };
  for (const key of Object.keys(alertTopics) as (keyof typeof defaultTopics)[]) {
    if (typeof input.topics?.[key] !== "boolean") reject("Confira os tipos de alerta.");
    alertTopics[key] = input.topics[key];
  }
  if (enabled && !Object.values(alertTopics).some(Boolean)) reject("Habilite pelo menos um tipo de alerta.");
  const teams = [...new Set(input.teams.map(v => clean(v,160)).filter(Boolean))];
  const roster = input.roster === undefined ? config.roster : cleanRoster(input.roster,config.projects);
  const alertsSince = enabled ? (config.recipientId === recipientId && config.alertsSince || now.toISOString()) : undefined;
  return { ...config, revision: randomUUID(), teams, roster, alertTopics, recipientId, alertsSince };
}

export function editPortfolio(previous: Portfolio, input: Portfolio, admin: boolean, users: number[], now = new Date(), assignable?: number[], actor = 0): Portfolio {
  if (input?.revision !== previous.revision) reject("A carteira mudou. Atualize a página antes de salvar.", 409);
  if (!Array.isArray(input.projects) || input.projects.length > 100 || !Array.isArray(input.teams) || input.teams.length > 80)
    reject("Confira a lista de projetos e equipes.");
  const byClient = new Map(previous.projects.map(p => [p.client, p]));
  const seen = new Set<string>();
  const projects = input.projects.map(raw => {
    const client = clean(raw?.client, 200);
    const prior = byClient.get(client);
    if (!admin && !prior && !assignable) reject("Somente a administração pode alterar a carteira.", 403);
    const identity = client.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (identity.length < 3 || seen.has(identity) || (!prior && (resolveSimerClient(client) || /^SIAGRI SISTEMAS/i.test(client))))
      reject("Organização inválida, duplicada ou já cadastrada no SIMER.");
    seen.add(identity);
    const lead = admin ? raw.lead : prior?.lead ?? null;
    const live = admin ? raw.live : prior?.live ?? "";
    const start = admin || assignable ? raw.start : prior!.start;
    const consultants = admin || assignable ? raw.consultants : prior!.consultants;
    if (!admin && assignable && Array.isArray(consultants) && consultants.some(id =>
      !assignable.includes(id) && !prior?.consultants.includes(id)))
      reject("Selecione contas com o perfil de consultor de Implantação.", 403);
    const aliases = (admin || assignable ? raw.consultantNames : undefined) ?? prior?.consultantNames ?? [];
    if (!Array.isArray(aliases) || aliases.length > 100) reject("Confira a lista de consultores do Movidesk.");
    const consultantNames = [...new Set(aliases.map(v => clean(v, 160)).filter(Boolean))];
    if (consultantNames.some(name => name.length < 3 || name.includes("@"))) reject("Informe o nome completo do Movidesk, sem e-mail.");
    if (!Array.isArray(consultants) || consultants.some(id => !users.includes(id) && !prior?.consultants.includes(id))
      || (lead !== null && !users.includes(lead) && prior?.lead !== lead)) reject("Selecione usuários válidos.");
    const { forecast, stage, progress } = raw;
    if (![start, forecast, live].every(v => v === "" || (typeof v === "string" && coordinationDateBoundary(v)))
      || (start && ((forecast && forecast < start) || (live && live < start))) || live > coordinationDayKey(now)
      || (client === comagClient && live !== prior?.live)) reject("Confira as datas. A entrada efetiva não pode ser futura e a virada da COMAG é fixa.");
    if (stage === "Encerrado" && !live) reject("Registre a entrada efetiva antes de encerrar o projeto.");
    if (!stages.includes(stage) || (progress !== null && (!Number.isInteger(progress) || progress < 0 || progress > 100)))
      reject("Confira a etapa e o percentual de conclusão.");
    const pending = admin && typeof raw.pending === "boolean" ? raw.pending : prior?.pending;
    const forecastChange = prior && prior.forecast !== forecast ? { at: now.toISOString(), previous: prior.forecast } : prior?.forecastChange;
    const changes: string[] = [];
    if (prior) {
      if (prior.stage !== stage) changes.push("Etapa · " + stage);
      if (prior.progress !== progress) changes.push("Progresso · " + (progress === null ? "Sem estimativa" : progress + "%"));
      if (prior.start !== start) changes.push("Data de início");
      if (prior.lead !== lead || JSON.stringify(prior.consultants) !== JSON.stringify(consultants) ||
          JSON.stringify(prior.consultantNames ?? []) !== JSON.stringify(consultantNames)) changes.push("Equipe do projeto");
      if (prior.notes !== clean(raw.notes, 1500) || prior.blocker !== clean(raw.blocker, 500)) changes.push("Impedimentos e próximos passos");
    }
    const details = raw.journey ?? prior?.journey;
    const journey = details ? checkedJourney(details, prior?.journey, { start, forecast, live }, now, actor, changes) : undefined;
    if (stage === "Encerrado" && !journey?.steps.some(s => s.phase === "Transição ao suporte" && s.done))
      reject("A transição ao suporte precisa ser concluída antes do encerramento.");
    return { ...(journey ? {journey} : {}), ...(consultantNames.length ? { consultantNames } : {}), ...(forecastChange ? { forecastChange } : {}), ...(pending === undefined ? {} : { pending: !live && pending }), client, lead, consultants: [...new Set(consultants)], start, forecast, live, stage, progress,
      blocker: clean(raw.blocker, 500), notes: clean(raw.notes, 1500) };
  });
  if (previous.projects.some(p => !projects.some(item => item.client === p.client))) reject("Projetos históricos devem ser preservados.");
  const teams = admin ? [...new Set(input.teams.map(v => clean(v, 160)).filter(Boolean))] : previous.teams;
  // Older project editors omit schedule. Keep it even on unrelated saves.
  const schedule = input.schedule === undefined ? previous.schedule ?? [] : cleanSchedule(input.schedule, projects);
  const roster = admin && input.roster !== undefined ? cleanRoster(input.roster, projects) : previous.roster;
  const recipientId = admin && input.recipientId !== undefined ? input.recipientId : previous.recipientId;
  if (recipientId != null && recipientId !== previous.recipientId && !users.includes(recipientId))
    reject("Selecione uma liderança ativa de Implantação.");
  const alertsSince = recipientId === previous.recipientId ? previous.alertsSince : now.toISOString();
  return { revision: randomUUID(), teams, projects, schedule, ...(previous.alertTopics ? {alertTopics: previous.alertTopics} : {}), ...(roster ? { roster } : {}),
    ...(recipientId ? { recipientId, alertsSince } : {}) };
}
export function phaseAt(project: Project, date: Date) {
  if (project.productionOnly) return "production";
  if (project.start && date < coordinationDateBoundary(project.start)!) return null;
  return project.live && date >= coordinationDateBoundary(project.live)! ? "production" : "implementation";
}

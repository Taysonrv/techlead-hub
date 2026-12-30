import { randomUUID } from "node:crypto";
import { prisma } from "../database/prisma";
import { canConfigureImplementation, phaseAt, reject, type Access, type Project } from "../domain/Implementation";
import { readPortfolio } from "./ImplementationService";
import { systemConfigurationService as secrets } from "./SystemConfigurationService";

const key = "implementation.teams.v1";
export type TeamsRoute = { client: string; webhook: string; enabled: boolean; routeId: string; since: string };
type Settings = { revision: string; routes: TeamsRoute[] };

function authorize(user: Access) {
  if (!canConfigureImplementation(user)) reject("Sem permissão para configurar os fluxos da Implantação.", 403);
}

export async function implementationProjects() {
  const { config } = await readPortfolio();
  const now = new Date();
  return config.projects.filter(p => !p.pending && p.stage !== "Encerrado" && phaseAt(p, now) === "implementation");
}

function workflowId(endpoint: string) {
  const url = URL.parse(endpoint);
  const path = url?.pathname.match(/\/workflows\/([a-z0-9-]+)\/triggers\/[\w-]+\/(?:paths\/)?invoke\/?$/i);
  if (!url || url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
      !/\.(?:logic\.azure\.com|api\.powerplatform\.com)$/.test(url.hostname) ||
      !path || !url.searchParams.get("sig") || endpoint.length > 4096) {
    reject("Informe a URL HTTPS assinada do fluxo do Teams criado para o grupo.");
  }
  return path[1]!.toLowerCase();
}

export function parseRoutes(input: unknown, previous: TeamsRoute[], clients: string[], now = new Date()): TeamsRoute[] {
  if (!Array.isArray(input) || input.length !== 3) reject("Informe os três campos de configuração dos fluxos.");
  const usedClients = new Set<string>();
  const workflows = new Set<string>();
  return input.map((r, i) => {
    if (!r || typeof r.client !== "string" || typeof r.webhook !== "string" || typeof r.enabled !== "boolean")
      reject("Configuração de fluxo inválida.");
    const { client, enabled } = r;
    const old = previous[i];
    const webhook = r.webhook.trim() || (client && old && old.client === client ? old.webhook : "");
    if (client) {
      if (!clients.includes(client) && (enabled || old?.client !== client || r.webhook.trim()))
        reject("Selecione um cliente em implantação.");
      if (usedClients.has(client)) reject("Selecione clientes diferentes para cada grupo.");
      if (!webhook) reject("Informe o webhook do grupo do cliente selecionado.");
      const id = workflowId(webhook);
      if (workflows.has(id)) reject("Cada grupo precisa de um fluxo próprio do Teams.");
      usedClients.add(client);
      workflows.add(id);
    } else if (enabled || webhook) reject("Selecione o cliente do fluxo.");
    if (old && old.client === client && old.enabled === enabled && old.webhook === webhook) return old;
    return { client, enabled, webhook, routeId: randomUUID(), since: now.toISOString() };
  });
}

export async function readTeamsSettings(db = prisma) {
  const row = await db.systemSetting.findUnique({ where: { key }, select: { value: true } });
  const settings: Settings = row ? JSON.parse(secrets.decrypt(row.value)) : {
    revision: "", routes: Array.from({ length: 3 }, () => ({ client: "", webhook: "", enabled: false, routeId: "", since: "" })),
  };
  return { settings, stored: row?.value };
}

function publicSettings({ revision, routes }: Settings, projects: Project[]) {
  const clients = projects.map(p => p.client);
  return { revision, clients, routes: routes.map(({ client, enabled, webhook }) =>
    ({ client, enabled: enabled && clients.includes(client), configured: Boolean(webhook) })) };
}

export async function implementationTeamsSettings(user: Access) {
  authorize(user);
  const [{ settings }, projects] = await Promise.all([readTeamsSettings(), implementationProjects()]);
  return publicSettings(settings, projects);
}

export async function saveImplementationTeams(user: Access, input: { revision?: unknown; routes?: unknown }) {
  authorize(user);
  const [{ settings, stored }, projects] = await Promise.all([readTeamsSettings(), implementationProjects()]);
  const conflict = () => reject("Os fluxos foram alterados. Recarregue as configurações antes de salvar.", 409);
  if (input?.revision !== settings.revision) conflict();
  const routes = parseRoutes(input.routes, settings.routes, projects.map(p => p.client));
  const next = { revision: randomUUID(), routes };
  if ((process.env.SYSTEM_CONFIG_KEY?.trim().length ?? 0) < 32)
    reject("Configure a chave compartilhada do Hub no servidor para salvar os fluxos.", 503);
  const data = { value: secrets.encrypt(JSON.stringify(next)), encrypted: true, updatedById: user.userId };
  await prisma.$transaction(async tx => {
    const result = stored
      ? await tx.systemSetting.updateMany({ where: { key, value: stored }, data })
      : await tx.systemSetting.createMany({ data: [{ key, ...data }], skipDuplicates: true });
    if (!result.count) conflict();
    await tx.auditLog.create({ data: { userId: user.userId, entity: "SystemSetting", entityId: key,
      action: "IMPLEMENTATION_TEAMS_UPDATED", metadata: { routes: publicSettings(next, projects).routes } } });
  });
  return publicSettings(next, projects);
}

import { norm } from "./SupportMetrics";
import type {
  Prisma,
} from "@prisma/client";
import { AZURE_PRODUCTIVITY_TYPES } from "./AzureProductivityRules";

/**
 * Fonte única de verdade do escopo operacional do TechLead Hub.
 *
 * Os valores correspondem exatamente aos nomes recebidos nas
 * integrações atuais do Movidesk e do Azure DevOps. A comparação
 * é case-insensitive para tolerar diferenças apenas de capitalização.
 */
export const DEX_SEEDS = "DEX SEEDS";
export const COOPERMUTUM = "COOPERMUTUM";
const originalClients = [
  "BOM JESUS COOPERATIVA AGROINDUSTRIAL - LAPA-PR",
  "CAMP - PRUDENTOPOLIS-PR",
  "COAGRO - CAPANEMA-PR",
  "COAP - SORRISO-MT",
  "COOAZUL - COOPERATIVA AGROINDUSTRIAL VALE DO AZUL - SANTA CARMEM-MT",
  "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR",
  "COPERAMA - ITURAMA-MG",
  COOPERMUTUM,
  DEX_SEEDS,
] as const;

export const SIMER_CLIENTS: string[] = [...originalClients];
export function additionalProjectClients() {
  return SIMER_CLIENTS.filter(name => !originalClients.some(c=>c===name));
}
const SIMER_CLIENT_ALIASES: ReadonlyArray<{
  canonical: (typeof SIMER_CLIENTS)[number];
  aliases: readonly string[];
}> = [
  {
    canonical: "BOM JESUS COOPERATIVA AGROINDUSTRIAL - LAPA-PR",
    aliases: ["BOM JESUS", "COOPERATIVA BOM JESUS - LAPA-PR"],
  },
  {
    canonical: "CAMP - PRUDENTOPOLIS-PR",
    aliases: ["CAMP"],
  },
  {
    canonical: "COAGRO - CAPANEMA-PR",
    aliases: ["COAGRO"],
  },
  {
    canonical: "COAP - SORRISO-MT",
    aliases: ["COAP"],
  },
  {
    canonical: "COOAZUL - COOPERATIVA AGROINDUSTRIAL VALE DO AZUL - SANTA CARMEM-MT",
    aliases: ["COOAZUL", "VALE DO AZUL"],
  },
  {
    canonical: "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR",
    aliases: ["COMAG", "COOPERATIVA AGROPECUARIA COMAG"],
  },
  {
    canonical: "COPERAMA - ITURAMA-MG",
    aliases: ["COPERAMA"],
  },
  { canonical: DEX_SEEDS, aliases: ["DEX"] },
  { canonical: COOPERMUTUM, aliases: ["COPERMUTUM"] },
] as const;

function normalizeClientScopeValue(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/gi, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleUpperCase("pt-BR");
}

export function resolveSimerClient(
  value: string | null | undefined,
): (typeof SIMER_CLIENTS)[number] | null {
  if (!value?.trim()) return null;

  const normalized = normalizeClientScopeValue(value);

  const exact = SIMER_CLIENTS.find(
    (client) => normalizeClientScopeValue(client) === normalized,
  );
  if (exact) return exact;

  const aliasMatch = SIMER_CLIENT_ALIASES.find(({ aliases }) =>
    aliases.some((alias) => {
      const token = normalizeClientScopeValue(alias);
      return normalized === token;
    }),
  );

  return aliasMatch?.canonical ?? null;
}

const originalNames = [...new Set([...SIMER_CLIENTS, ...SIMER_CLIENT_ALIASES.flatMap(({ aliases }) => aliases)])];

export const SIMER_CLIENT_SCOPE_NAMES = [...originalNames];

// Carteira do report de novembro da coordenação. O cadastro completo continua
// disponível para importação, apontamentos, consulta da implantação e avisos.
export const IMPLEMENTATION_CLIENTS = [
  "CAMP - PRUDENTOPOLIS-PR",
  "COAGRO - CAPANEMA-PR",
  "COOAZUL - COOPERATIVA AGROINDUSTRIAL VALE DO AZUL - SANTA CARMEM-MT",
  COOPERMUTUM,
  DEX_SEEDS,
] as const satisfies readonly (typeof SIMER_CLIENTS)[number][];
const originalProduction = [
  "BOM JESUS COOPERATIVA AGROINDUSTRIAL - LAPA-PR",
  "COAP - SORRISO-MT",
  "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR",
  "COPERAMA - ITURAMA-MG",
] as const satisfies readonly (typeof SIMER_CLIENTS)[number][];
export const PRODUCTION_CLIENTS: string[] = [...originalProduction];
const productionClients = new Set<string>(PRODUCTION_CLIENTS);
const comag = "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR";
export const COMAG_PRODUCTION_START = new Date("2026-10-23T03:00:00.000Z");

export function resolveProductionClient(value: string | null | undefined) {
  const client = resolveSimerClient(value);
  return client && productionClients.has(client) ? client : null;
}

export function productionStartForClient(client: string) {
  return starts.get(resolveSimerClient(client) ?? "") ?? null;
}

export function implementationLinkQuery(client: string | null, created: Date | null) {
  const canonical = resolveSimerClient(client);
  if (!canonical) return "";
  const cut = starts.get(canonical);
  const inImplementation = !productionClients.has(canonical) || (cut && created && created < cut);
  return inImplementation ? "&carteira=implantacao" : "";
}

export function portfolioNames(client: string) {
  return SIMER_CLIENT_SCOPE_NAMES.filter(name => resolveSimerClient(name) === client);
}

export const PRODUCTION_CLIENT_NAMES = PRODUCTION_CLIENTS.flatMap(portfolioNames);
const implementationNames = IMPLEMENTATION_CLIENTS.flatMap(portfolioNames);
const starts = new Map([[comag, COMAG_PRODUCTION_START]]);

// Keep the existing array references used by the sync and reporting services.
export function applyProjectScope(projects: {client: string; live: string}[]) {
  const extra = projects.map(p => p.client).filter(c => !originalClients.some(name => name === c));
  SIMER_CLIENTS.splice(0, Infinity, ...originalClients, ...extra);
  SIMER_CLIENT_SCOPE_NAMES.splice(0, Infinity, ...originalNames, ...extra);
  productionClients.clear();
  originalProduction.forEach(c => productionClients.add(c));
  starts.clear();
  starts.set(comag, COMAG_PRODUCTION_START);
  for (const p of projects) if (p.live && p.client !== comag) {
    productionClients.add(p.client);
    starts.set(p.client, new Date(p.live + "T03:00:00.000Z"));
  }
  PRODUCTION_CLIENTS.splice(0, Infinity, ...productionClients);
  PRODUCTION_CLIENT_NAMES.splice(0, Infinity, ...[...productionClients].flatMap(portfolioNames));
  implementationNames.splice(0, Infinity, ...SIMER_CLIENTS.filter(c => !productionClients.has(c)).flatMap(portfolioNames));
}
function permanentProductionNames() {
  return PRODUCTION_CLIENT_NAMES.filter(name => !starts.has(resolveSimerClient(name)!));
}

export const OPERATIONAL_SCOPE_START = new Date("2026-01-01T00:00:00.000Z");
export const SUPPORT_COORDINATOR = "WELLINGTON ALVES GOLD" as const;

export const SUPPORT_ANALYSTS = [
  "ALAN KARDEK DA SILVA BARROS NETO",
  "DÉBORA DAL CORREIA",
  "DIEGO OLIVEIRA ARANTES",
  "LUIZ ANTÔNIO COSTA CUNHA",
  "RENAN BRENO CARVALHO",
  "TAYSON ALVES DE ARAUJO",
  "THIAGO DE LIMA MACHADO",
  "ANDRÉ LUIS DE LIMA DIAS",
] as const;

export const SUPPORT_TEAMS = {
  "Suporte N1": ["ANDRÉ LUIS DE LIMA DIAS", "DÉBORA DAL CORREIA", "THIAGO DE LIMA MACHADO", "TAYSON ALVES DE ARAUJO"],
  "Suporte N2": ["TAYSON ALVES DE ARAUJO", "LUIZ ANTÔNIO COSTA CUNHA"],
  "Suporte N3": ["TAYSON ALVES DE ARAUJO", "RENAN BRENO CARVALHO"],
  "Legislação N1": ["ALAN KARDEK DA SILVA BARROS NETO", "TAYSON ALVES DE ARAUJO"],
  "Legislação N2": ["ALAN KARDEK DA SILVA BARROS NETO", "TAYSON ALVES DE ARAUJO"],
  "Legislação N3": ["ALAN KARDEK DA SILVA BARROS NETO", "TAYSON ALVES DE ARAUJO"],
  "Coordenação": [SUPPORT_COORDINATOR],
} as const;

export type SupportTeamName = keyof typeof SUPPORT_TEAMS;

export const SUPPORT_OPERATIONAL_MEMBERS = [
  ...SUPPORT_ANALYSTS,
  SUPPORT_COORDINATOR,
] as const;

export function simerClientTicketScope(): Prisma.TicketWhereInput {
  return {
    AND: [
      {
        createdDate: { gte: OPERATIONAL_SCOPE_START },
      },
      {
        client: {
          in: SIMER_CLIENT_SCOPE_NAMES,
          mode: "insensitive",
        },
      },
    ],
  };
}

/**
 * Escopo principal das telas Movidesk: somente atendimentos criados a partir
 * de 01/01/2026 e pertencentes aos clientes da carteira SIMER.
 * Cliente, produto e responsável precisam pertencer à carteira operacional.
 */

export const CONDITIONAL_SUPPORT_CLIENTS = ["SIAGRI SISTEMAS"] as const;

export const SIAGRI_ORGANIZATIONS = ["SIAGRI SISTEMAS - RIO VERDE-GO (MATRIZ)", "SIAGRI SISTEMAS"];
export const COOPERMUTUM_SUBJECT_NAMES = [COOPERMUTUM, "COPERMUTUM"];

// A matriz registra demandas de vários projetos. A palavra inteira no assunto
// vale somente para essas organizações e nunca substitui o cliente de origem.
export function isCoopermutumSubject(client?: string | null, subject?: string | null) {
  return !!client && SIAGRI_ORGANIZATIONS.includes(client.trim().toUpperCase())
    && /(?:^|[^\p{L}\p{N}])coo?permutum(?:$|[^\p{L}\p{N}])/iu.test(subject ?? "");
}

// Pré-seleção SQL. A Central valida os limites da palavra antes de exibir a linha.
export function coopermutumSubjectScope(): Prisma.TicketWhereInput {
  return {
    ticketType: 2,
    client: { in: SIAGRI_ORGANIZATIONS, mode: "insensitive" },
    OR: COOPERMUTUM_SUBJECT_NAMES.map(name => ({ subject: { contains: name, mode: "insensitive" } })),
  };
}

// Usado apenas no enriquecimento remoto, sem ampliar o escopo do Suporte.
let syncAuthors:string[] = [];
let syncEmails:string[] = [];
export function setSyncAuthors(names:string[],emails:string[]=[]) { syncAuthors = names; syncEmails = emails; }
export function syncClientScope(): Prisma.TicketWhereInput {
  return { OR: [
    { client: { in: SIMER_CLIENT_SCOPE_NAMES, mode: "insensitive" } },
    coopermutumSubjectScope(),
    ...(syncAuthors.length || syncEmails.length ? [{ticketType:2,client:{in:SIAGRI_ORGANIZATIONS,mode:"insensitive" as const},
      OR:[{createdBy:{in:syncAuthors,mode:"insensitive" as const}},
        ...syncEmails.map(email=>({rawData:{path:["createdBy","email"],equals:email,mode:"insensitive" as const}}))]}] : []),
  ] };
}

/** A regra geral de Suporte continua exigindo analista reconhecido. */
export function isConditionalSupportTicket(client: string | null | undefined, owner: string | null | undefined): boolean {
  return Boolean(client && CONDITIONAL_SUPPORT_CLIENTS.some(name => normalizeClientScopeValue(client).startsWith(normalizeClientScopeValue(name))) && isSupportAnalyst(owner));
}

export const SIMER_EXCLUDED_PRODUCTS = ["AGB", "CLOVER", "SIAGRI WEB"] as const;

const ticketProductFields = ["service", "serviceFirstLevel", "serviceSecondLevel", "serviceThirdLevel", "ownerTeam"] as const;

export function simerSupportTicketScope(includeDeleted = false): Prisma.TicketWhereInput {
  return {
    AND: [
      simerClientTicketScope(),
      { owner: { in: [...SUPPORT_ANALYSTS], mode: "insensitive" } },
      ...(includeDeleted ? [] : [{ isDeleted: false }]),
      // Um nível vazio não é evidência de produto excluído. A comparação SQL
      // com NULL precisa do ramo explícito para não descartar o atendimento.
      ...ticketProductFields.map((field): Prisma.TicketWhereInput => ({
        OR: [
          { [field]: null },
          { NOT: { OR: SIMER_EXCLUDED_PRODUCTS.map(product => ({ [field]: { contains: product, mode: "insensitive" } })) } },
        ],
      })),
      { OR: ticketProductFields.map(field => ({ [field]: { contains: "SIMER", mode: "insensitive" } })) },
    ],
  };
}

// O PSG atribui o atendimento à equipe atual. O responsável só decide a
// salvaguarda da Coordenação. Soluções de contorno abertas pelo suporte contam.
const squadLabels = ["BDS", "BANCO DE DADOS", ...[1, 2, 3].flatMap(n =>
  [`N${n}`, `SUPORTE N${n}`, `LEGISLAÇÃO N${n}`, `LEGISLACAO N${n}`, `LEGISLAÇAO N${n}`])];
function simerTeamNames(labels: string[]) {
  return [...new Set(labels.flatMap(label =>
    [" | ", " - ", " / ", " "].flatMap(sep =>
      [`SIMER${sep}${label}`, `SUPORTE SIMER${sep}${label}`, `${label}${sep}SIMER`,
       `SIMER${sep}SUPORTE${sep}${label}`, `SUPORTE${sep}SIMER${sep}${label}`])) )];
}
// No Movidesk, Legislação também pode aparecer como segmento entre produto e nível.
const legislationTeams = [1, 2, 3].flatMap(level =>
  ["LEGISLAÇÃO", "LEGISLACAO"].flatMap(area =>
    [" | ", "| ", " |", "|"].flatMap(before =>
      [" | ", "| ", " |", "|"].map(after => `SUPORTE SIMER${before}${area}${after}N${level}`))));
const indicatorTeams = [...simerTeamNames(squadLabels), ...legislationTeams];
const coordinationTeams = simerTeamNames(["COORDENAÇÃO", "COORDENACAO"]);

export type PortfolioSelection = "production" | "implementation" | "all";

export function parsePortfolio(value: unknown): PortfolioSelection | null {
  if (value === undefined) return "production";
  return value === "production" || value === "implementation" || value === "all" ? value : null;
}

export function portfolioTicketScope(phase: PortfolioSelection): Prisma.TicketWhereInput {
  if (phase === "all") return { OR: [portfolioTicketScope("production"), portfolioTicketScope("implementation")] };
  const implementation = phase === "implementation";
  const names = implementation ? implementationNames : permanentProductionNames();
  return {
    OR: [
      { client: { in: names, mode: "insensitive" } },
      ...Array.from(starts, ([client, date]): Prisma.TicketWhereInput => ({
        client: { in: portfolioNames(client), mode: "insensitive" },
        createdDate: implementation ? { lt: date } : { gte: date },
      })),
    ],
  };
}

const supportLabels = ["Bom Jesus", "COAP", "COMAG", "Coperama"];
export function supportLabel(value: string | null) {
  const canonical = resolveSimerClient(value);
  if (!canonical) return value?.trim() ?? "";
  const index = originalProduction.findIndex(name => name === canonical);
  return supportLabels[index] ?? canonical;
}

export function supportCustomers() {
  // Sem lista explícita, a virada de carteira cadastrada pelo Hub continua válida.
  const configured = process.env.INDICATORS_CLIENTS?.split(";").map(name => name.trim()).filter(Boolean);
  const clients = (configured ?? PRODUCTION_CLIENTS).filter(name => !resolveSimerClient(name) || resolveProductionClient(name));
  return new Map(clients.map(name => [norm(supportLabel(name)), supportLabel(name)]));
}

const coordinators = [SUPPORT_COORDINATOR, "WELLINGTON GOLD"];
const coordinationException = 839948;
const teamPrefix = "SUPORTE SIMER";
const excludedTeams = ["INSUMOS", "IMPLANTA"];
export function supportCustomer(t: {
  client: string | null; createdDate: Date; ticketType: number | null; ownerTeam: string | null;
  owner: string | null; isDeleted: boolean; movideskId: number;
}, customers: Map<string, string>) {
  const team = norm(t.ownerTeam);
  const customer = customers.get(norm(supportLabel(t.client)));
  const start = productionStartForClient(t.client ?? "");
  if (!customer || t.isDeleted || t.ticketType !== 2 || (start && t.createdDate < start) ||
      !team.startsWith(teamPrefix) || excludedTeams.some(word => team.includes(word))) return null;
  if (team.includes("COORDENACAO") && coordinators.includes(norm(t.owner)) &&
      t.movideskId !== coordinationException) return null;
  return customer;
}

function supportWhere(includeDeleted: boolean): Prisma.TicketWhereInput {
  const customers = supportCustomers();
  const names = [...new Set([...customers.values(), ...SIMER_CLIENT_SCOPE_NAMES.filter(n => customers.has(norm(supportLabel(n))))])];
  const groups: Prisma.TicketWhereInput[] = [
    { client: { in: names.filter(n => !productionStartForClient(n)), mode: "insensitive" } },
  ];
  for (const [client, date] of starts) {
    if (customers.has(norm(supportLabel(client)))) groups.push({
      client: { in: portfolioNames(client), mode: "insensitive" }, createdDate: { gte: date },
    });
  }
  const contains = (word: string): Prisma.TicketWhereInput => ({ ownerTeam: { contains: word, mode: "insensitive" } });
  return {
    ...(includeDeleted ? {} : { isDeleted: false }), ticketType: 2,
    ownerTeam: { startsWith: teamPrefix, mode: "insensitive" },
    AND: [
      { OR: groups },
      { NOT: { OR: excludedTeams.map(contains) } },
      // SQL NOT IN não inclui NULL. Um chamado sem responsável continua elegível.
      { OR: [{ movideskId: coordinationException }, { owner: null },
        { NOT: { owner: { in: coordinators, mode: "insensitive" } } },
        { NOT: { OR: ["COORDENAÇÃO", "COORDENACAO", "COORDENAÇAO", "COORDENACÃO"].map(contains) } }] },
    ],
  };
}

export function movideskDashboardScope(phase: PortfolioSelection = "production", includeDeleted = false): Prisma.TicketWhereInput {
  if (phase === "production") return supportWhere(includeDeleted);
  if (phase === "all") return { OR: [supportWhere(includeDeleted), movideskDashboardScope("implementation", includeDeleted)] };
  // A carteira de implantação preserva o conjunto de equipes e a salvaguarda originais.
  const responsibility: Prisma.TicketWhereInput = { OR: [
    { ownerTeam: { in: indicatorTeams, mode: "insensitive" } },
    { ownerTeam: { in: coordinationTeams, mode: "insensitive" },
      OR: [{ owner: { in: [...SUPPORT_ANALYSTS], mode: "insensitive" } }, { movideskId: 839948 }] },
  ] };
  return {
    ...(includeDeleted ? {} : { isDeleted: false }),
    ticketType: 2,
    AND: [portfolioTicketScope(phase), responsibility],
  };
}

export function ticketOperationalScope(includeDeleted = false): Prisma.TicketWhereInput {
  return movideskDashboardScope("production", includeDeleted);
}

export function scopedSyncTicketWhere(where: Prisma.TicketWhereInput = {}, includeDeleted = false): Prisma.TicketWhereInput {
  return {
    AND: [
      {
        createdDate: { gte: OPERATIONAL_SCOPE_START },
        ...(includeDeleted ? {} : { isDeleted: false }),
        OR: [
          syncClientScope(),
          { client: { startsWith: "SIAGRI SISTEMAS", mode: "insensitive" }, owner: { in: [...SUPPORT_ANALYSTS], mode: "insensitive" } },
        ],
      },
      where,
    ],
  };
}

export type OperationalSupportTicketSnapshot = {
  createdDate: Date;
  client: string | null;
  owner: string | null;
  service: string | null;
  serviceFirstLevel: string | null;
  serviceSecondLevel: string | null;
  serviceThirdLevel: string | null;
  ownerTeam: string | null;
  isDeleted: boolean;
};

/** Escopo de entrada para avisos da equipe, incluindo implantação. */
export function isInOperationalSimerSupportPortfolio(ticket: OperationalSupportTicketSnapshot): boolean {
  if (ticket.isDeleted || ticket.createdDate < OPERATIONAL_SCOPE_START || !isSupportAnalyst(ticket.owner)) return false;
  if (!resolveSimerClient(ticket.client)) return false;
  const products = [ticket.service, ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel, ticket.ownerTeam]
    .filter((value): value is string => Boolean(value))
    .map(normalizeClientScopeValue);
  if (SIMER_EXCLUDED_PRODUCTS.some((product) => products.some((value) => value.includes(normalizeClientScopeValue(product))))) return false;
  return products.some((value) => value.includes("SIMER"));
}

/** A Coordenação usa a mesma carteira estrita das demais telas. */
export function coordinationTicketScope(): Prisma.TicketWhereInput {
  return ticketOperationalScope();
}

/** Criadores de APOIO e Correção Clientes que entram nos avisos automáticos. */
const TASK_NOTIFICATION_CREATORS = [
  { name: "ANDRÉ LUIS DE LIMA DIAS", aliases: ["André Dias"] },
  { name: "TAYSON ALVES DE ARAUJO", aliases: ["Tayson Araujo"] },
  { name: "RENAN BRENO CARVALHO", aliases: ["Renan Sousa", "Renan Breno"] },
  { name: "ALAN KARDEK DA SILVA BARROS NETO", aliases: ["Alan Neto", "Alan Kardek"] },
  { name: "LUIZ ANTÔNIO COSTA CUNHA", aliases: ["Luiz Antônio", "Luiz Cunha", "Luiz Antônio Cunha", "Luiz Antônio da Costa Cunha"] },
] as const;

function azureNameVariants(names: readonly string[]) {
  return [...new Set(names.flatMap(name => [
    name,
    name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
  ]))];
}

export const AZURE_SUPPORT_CREATORS = azureNameVariants([
  ...SUPPORT_ANALYSTS,
  ...TASK_NOTIFICATION_CREATORS.flatMap(({ aliases }) => [...aliases]),
]);

const azureTaskNotificationCreators = azureNameVariants(TASK_NOTIFICATION_CREATORS.flatMap(({ name, aliases }) => [name, ...aliases]));
const supportTaskTypes = [AZURE_PRODUCTIVITY_TYPES.correction, AZURE_PRODUCTIVITY_TYPES.support];

/** Identidade do criador, sem confundir pessoas com nomes parecidos. */
export function resolveSupportCreator(value: string | null | undefined): string | null {
  const normalized = normalizeClientScopeValue(value?.replace(/\s*<[^<>]*>\s*$/, "") ?? "");
  const fullName = SUPPORT_ANALYSTS.find(name => normalizeClientScopeValue(name) === normalized);
  if (fullName) return fullName;
  return TASK_NOTIFICATION_CREATORS.find(({ aliases }) => aliases.some(alias =>
    normalizeClientScopeValue(alias) === normalized,
  ))?.name ?? null;
}

export function supportCreatorNames(value: string): string[] {
  const canonical = resolveSupportCreator(value);
  return canonical ? [...new Set(AZURE_SUPPORT_CREATORS.filter(name => resolveSupportCreator(name) === canonical))] : [];
}

export function isSupportTaskCreator(value: string | null | undefined) {
  const creator = resolveSupportCreator(value);
  return TASK_NOTIFICATION_CREATORS.some(({ name }) => name === creator);
}

export function isSupportTaskNotificationEligible(workItemType: string, createdByName: string | null | undefined) {
  const type = normalizeClientScopeValue(workItemType);
  return isSupportTaskCreator(createdByName)
    && supportTaskTypes.some(supportType => normalizeClientScopeValue(supportType) === type);
}

function azurePortfolioScope(creatorNames: readonly string[], clients: string[]): Prisma.AzureWorkItemWhereInput {
  return {
    client: { in: clients, mode: "insensitive" },
    OR: [
      { workItemType: { equals: AZURE_PRODUCTIVITY_TYPES.evolution, mode: "insensitive" } },
      {
        workItemType: { in: [...supportTaskTypes], mode: "insensitive" },
        createdByName: { in: [...creatorNames], mode: "insensitive" },
      },
    ],
  };
}

export function azureOperationalScope(phase: PortfolioSelection = "production"): Prisma.AzureWorkItemWhereInput {
  if (phase === "all") return { OR: [azureOperationalScope("production"), azureOperationalScope("implementation")] };
  const clients = phase === "production" ? PRODUCTION_CLIENT_NAMES : [...implementationNames, ...[...starts.keys()].flatMap(portfolioNames)];
  return { AND: [
    azurePortfolioScope(AZURE_SUPPORT_CREATORS, clients),
    { OR: [
      { client: { in: phase === "production" ? permanentProductionNames() : implementationNames, mode: "insensitive" } },
      ...Array.from(starts, ([client, date]): Prisma.AzureWorkItemWhereInput => ({
        client: { in: portfolioNames(client), mode: "insensitive" },
        azureCreatedAt: phase === "production" ? { gte: date } : { lt: date },
      })),
    ] },
  ] };
}

export function scopedAzureNotificationWhere(where: Prisma.AzureWorkItemWhereInput): Prisma.AzureWorkItemWhereInput {
  return { AND: [azurePortfolioScope(azureTaskNotificationCreators, SIMER_CLIENT_SCOPE_NAMES), where] };
}

export function coordinationAzureScope(): Prisma.AzureWorkItemWhereInput {
  return azureOperationalScope();
}

/** Os filtros opcionais apenas restringem a carteira obrigatória. */
export function scopedTicketWhere(where: Prisma.TicketWhereInput = {}, includeDeleted = false, phase: PortfolioSelection = "production"): Prisma.TicketWhereInput {
  return { AND: [movideskDashboardScope(phase, includeDeleted), where] };
}

export function scopedAzureWhere(where: Prisma.AzureWorkItemWhereInput = {}, phase: PortfolioSelection = "production"): Prisma.AzureWorkItemWhereInput {
  return { AND: [azureOperationalScope(phase), where] };
}

export function isSupportAnalyst(
  value:
    string |
    null |
    undefined,
) {
  const normalized =
    value
      ?.trim()
      .toLocaleUpperCase(
        "pt-BR",
      );

  return Boolean(
    normalized &&
    SUPPORT_ANALYSTS.some(
      (
        analyst,
      ) =>
        analyst.toLocaleUpperCase(
          "pt-BR",
        ) ===
        normalized,
    ),
  );
}


export function isSimerOperationalTeam(value: string | null | undefined) {
  const normalized = (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();

  if (!normalized) return false;

  const hasSimer = normalized.includes("SIMER");
  const isSupportLevel = /SUPORTE(?:\s*\|\s*|\s*-\s*|\s*\/\s*|\s+)N[123]/.test(normalized)
    || /N[123](?:\s*\|\s*|\s*-\s*|\s*\/\s*|\s+)SUPORTE/.test(normalized);
  const isLegalLevel = /LEGISLACAO(?:\s*\|\s*|\s*-\s*|\s*\/\s*|\s+)N[123]/.test(normalized)
    || /N[123](?:\s*\|\s*|\s*-\s*|\s*\/\s*|\s+)LEGISLACAO/.test(normalized);
  const isBds = /\bBDS\b|BANCO DE DADOS/.test(normalized);

  return (
    (hasSimer && (isSupportLevel || isLegalLevel || isBds)) ||
    normalized.includes("SIMER | SUPORTE") ||
    normalized.includes("SIMER - SUPORTE") ||
    normalized.includes("SIMER / SUPORTE") ||
    normalized.includes("SIMER | LEGISLACAO") ||
    normalized.includes("SIMER - LEGISLACAO") ||
    normalized.includes("SIMER / LEGISLACAO") ||
    normalized === "SUPORTE SIMER" ||
    normalized === "SIMER"
  );
}

export function isSimerOperationalResponsibility(owner: string | null | undefined, _ownerTeam: string | null | undefined) {
  return isSupportAnalyst(owner);
}

export function isSimerClient(
  value:
    string |
    null |
    undefined,
) {
  return resolveSimerClient(value) !== null;
}

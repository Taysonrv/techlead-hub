import assert from "node:assert/strict";
import test from "node:test";
import { parsePortfolio, COMAG_PRODUCTION_START, PRODUCTION_CLIENTS, movideskDashboardScope, azureOperationalScope, coordinationAzureScope, coordinationTicketScope, resolveSimerClient, scopedAzureWhere, scopedTicketWhere, SIMER_CLIENTS, SUPPORT_ANALYSTS, SUPPORT_TEAMS, ticketOperationalScope } from "../src/domain/OperationalScope";
import { knownProblemBelongsToScope } from "../src/services/KnownProblemScopeService";

// Avalia os operadores usados pelo escopo em registros de carteiras diferentes.
function matches(row: Record<string, unknown>, where: any): boolean {
  return Object.entries(where).every(([field, condition]: [string, any]) => {
    if (field === "AND") return (Array.isArray(condition) ? condition : [condition]).every((item: any) => matches(row, item));
    if (field === "OR") return condition.some((item: any) => matches(row, item));
    if (field === "NOT") return !matches(row, condition);
    if (condition === null || typeof condition !== "object") return row[field] === condition;
    const value = row[field];
    const text = (v: unknown) => condition.mode === "insensitive" ? String(v).toLowerCase() : String(v);
    if (condition.in && !condition.in.some((candidate: unknown) => text(candidate) === text(value))) return false;
    if (condition.startsWith && (value == null || !text(value).startsWith(text(condition.startsWith)))) return false;
    if (condition.contains && (value == null || !text(value).includes(text(condition.contains)))) return false;
    if ("equals" in condition && text(value) !== text(condition.equals)) return false;
    if ("not" in condition && value === condition.not) return false;
    if ("gte" in condition && (!(value instanceof Date) || value < condition.gte)) return false;
    if ("lt" in condition && (!(value instanceof Date) || value >= condition.lt)) return false;
    return true;
  });
}
const ticket = { ticketType: 2, client: SIMER_CLIENTS[0], owner: SUPPORT_ANALYSTS[5], service: "SIMER", ownerTeam: "SUPORTE SIMER | N3", createdDate: new Date("2026-09-01"), isDeleted: false };
const task = { azureCreatedAt: new Date("2026-11-01"), client: SIMER_CLIENTS[0], createdByName: "Tayson Araujo", assignedToName: "DESENVOLVEDOR", workItemType: "Correção Clientes", movideskTicket: 123 };

test("indicadores exigem cliente em produção, equipe atual elegível e atendimento público", () => {
  assert.equal(matches(ticket, ticketOperationalScope()), true);
  assert.ok(matches({ ...ticket, ownerTeam: "SUPORTE SIMER| LEGISLAÇÃO | N3" }, ticketOperationalScope()));
  for (const bad of [{ client: "OUTRO CLIENTE" }, { ownerTeam: "Produto" }, { ticketType: 1 }, { client: "SIAGRI SISTEMAS" }, { isDeleted: true }, {client: "CAMP"}]) {
    assert.equal(matches({ ...ticket, ...bad }, ticketOperationalScope()), false, JSON.stringify(bad));
  }
});
test("corrections and support require a portfolio client and a support creator", () => {
  const scope = azureOperationalScope();
  for (const workItemType of ["Correção Clientes", "APOIO"]) {
    const row = { ...task, workItemType };
    assert.equal(matches(row, scope), true);
    assert.equal(matches({ ...row, client: "OUTRO CLIENTE" }, scope), false);
    assert.equal(matches({ ...row, createdByName: "Joel Kunrath" }, scope), false);
    assert.equal(matches({ ...row, createdByName: "Renan Stein" }, scope), false);
    assert.equal(matches({ ...row, createdByName: null }, scope), false);
  }
  assert.equal(matches({ ...task, workItemType: "Feature" }, scope), false);
});
test("Azure recognizes explicit team aliases and keeps developer assignment separate", () => {
  for (const name of ["Alan Neto", "Renan Sousa", "Tayson Araujo", ...SUPPORT_ANALYSTS]) assert.equal(matches({ ...task, createdByName: name }, azureOperationalScope()), true);
  assert.equal(matches({ ...task, client: "BOM JESUS" }, azureOperationalScope()), true);
});
test("o sino associa os cinco nomes do Hub aos respectivos APOIOs e correções do Azure", async t => {
  const { prisma } = await import("../src/database/prisma");
  const { NotificationService } = await import("../src/services/NotificationService");
  const users = [SUPPORT_ANALYSTS[0], SUPPORT_ANALYSTS[4], SUPPORT_ANALYSTS[5], "Luiz Antônio", "André Dias"];
  const creators = ["Alan Neto", "Renan Sousa", "Tayson Araujo", "Luiz Cunha", "ANDRÉ LUIS DE LIMA DIAS"];
  const now = new Date();
  const items = creators.flatMap((createdByName, index) => {
    const fields = { ...task, createdByName, azureChangedAt: now, updatedAt: now, deliveredVersion: null };
    return [
      { ...fields, id: index + 1, workItemType: "APOIO", title: "Apoio de teste", state: "Registro" },
      { ...fields, id: index + 11, workItemType: "Correção Clientes", title: "Correção de teste", state: "Concluído" },
    ];
  });
  const workItems = [
    ...items,
    { ...items[0]!, id: 21, createdByName: SUPPORT_ANALYSTS[1], assignedToName: "Luiz Antonio" },
    { ...items[2]!, id: 22, client: "OUTRO CLIENTE" },
  ];

  function stub<Args extends unknown[], Result>(target: object, key: string, implementation: (...args: Args) => Result) {
    const delegate = target as Record<string, unknown>;
    const original = delegate[key];
    delegate[key] = implementation;
    t.after(() => { delegate[key] = original; });
  }

  stub(prisma.user, "findUnique", async ({ where }: { where: { id: number } }) => ({
    name: users[where.id - 1], username: `teste-${where.id}`, email: null, role: "ANALISTA", permissions: [],
  }));
  stub(prisma.ticket, "findMany", async () => []);
  stub(prisma.azureWorkItem, "findMany", async ({ where }: { where: unknown }) => workItems.filter(row => matches(row, where)));
  stub(prisma.chatMessage, "findMany", async () => []);
  stub(prisma, "$queryRaw", async () => []);
  const service = new NotificationService();
  t.mock.method(service, "meetingNotificationsForUser", async () => []);
  t.mock.method(service, "teamActionNotificationsForUser", async () => []);

  for (const [index] of users.entries()) {
    const { notifications } = await service.listForUser(index + 1);
    assert.deepEqual(notifications.map(({ workItemId, kind, path }) => [workItemId, kind, path]), [
      [index + 1, "AZURE_UPDATED", `/apoios?task=${index + 1}`],
      [index + 11, "AZURE_COMPLETED", `/correcoes?task=${index + 11}`],
    ]);
  }
});

test("optional OR filters and direct IDs cannot override the required portfolio", () => {
  const filter = { OR: [{ id: 123 }, { client: "OUTRO CLIENTE" }] };
  assert.equal(matches({ ...ticket, id: 123, ownerTeam: "Produto" }, scopedTicketWhere(filter)), false);
  assert.equal(matches({ ...task, id: 123, client: "OUTRO CLIENTE" }, scopedAzureWhere(filter)), false);
  assert.equal(matches({ ...task, id: 123 }, scopedAzureWhere(filter)), true);
});
test("Coordination shares the mandatory operational scope", () => {
  assert.deepEqual(coordinationTicketScope(), ticketOperationalScope());
  assert.deepEqual(coordinationAzureScope(), azureOperationalScope());
});
test("client aliases are exact and do not admit similarly named external clients", () => {
  assert.equal(resolveSimerClient("coap"), SIMER_CLIENTS[3]);
  assert.equal(resolveSimerClient("COAP OUTRO CLIENTE"), null);
  assert.equal(resolveSimerClient("NOVA COAGRO"), null);
});
test("known problems exclude external clients and out-of-scope links", () => {
  const tickets = new Set([123]); const tasks = new Set([45]);
  assert.equal(knownProblemBelongsToScope({ client: "COAP", movideskTicket: "123", azureWorkItem: "45" }, tickets, tasks), true);
  assert.equal(knownProblemBelongsToScope({ client: "OUTRO CLIENTE" }, tickets, tasks), false);
  assert.equal(knownProblemBelongsToScope({ client: "COAP", movideskTicket: "999" }, tickets, tasks), false);
  assert.equal(knownProblemBelongsToScope({ azureWorkItem: "999" }, tickets, tasks), false);
  assert.equal(knownProblemBelongsToScope({}, tickets, tasks), true);
});

test("direct Azure detail applies the portfolio and creator rules for each type", async (t) => {
  const { prisma } = await import("../src/database/prisma");
  const { AzureWorkItemService } = await import("../src/services/AzureWorkItemService");
  const originalFindFirst = prisma.azureWorkItem.findFirst;
  const originalFindChildren = prisma.azureWorkItem.findMany;
  const originalFindTickets = prisma.ticket.findMany;
  const originalQueryHistory = prisma.$queryRaw;
  t.after(() => {
    prisma.azureWorkItem.findFirst = originalFindFirst;
    prisma.azureWorkItem.findMany = originalFindChildren;
    prisma.ticket.findMany = originalFindTickets;
    prisma.$queryRaw = originalQueryHistory;
  });

  let record: Record<string, unknown> = { ...task, id: 123, client: "OUTRO CLIENTE" };
  prisma.azureWorkItem.findFirst = (async ({ where }: { where: unknown }) => matches(record, where) ? record : null) as typeof originalFindFirst;
  prisma.azureWorkItem.findMany = (async () => []) as typeof originalFindChildren;
  prisma.ticket.findMany = (async () => []) as typeof originalFindTickets;
  prisma.$queryRaw = (async () => []) as typeof originalQueryHistory;

  const service = new AzureWorkItemService();
  assert.equal(await service.getById(123), null);
  record = { ...task, id: 123, createdByName: "PRODUTO" };
  assert.equal(await service.getById(123), null);
  record = { ...record, workItemType: "Evolução" };
  const detail = await service.getById(123);
  assert.equal(detail?.id, 123);
  assert.equal(detail?.createdByName, "PRODUTO");
  record = { ...record, client: "OUTRO CLIENTE" };
  assert.equal(await service.getById(123), null);
});

test("direct ticket investigation returns 404 outside the operational portfolio", async () => {
  const { prisma } = await import("../src/database/prisma");
  const { GlobalController } = await import("../src/controllers/GlobalController");
  const original = prisma.ticket.findFirst;
  const record = { ...ticket, movideskId: 123, ownerTeam: "Produto" };
  prisma.ticket.findFirst = (async (args: any) => matches(record, args.where) ? record : null) as typeof original;
  let status = 200;
  const response = { status(code: number) { status = code; return this; }, json() { return this; } };
  try {
    await new GlobalController().investigate({ query: { q: "123" } } as any, response as any);
    assert.equal(status, 404);
  } finally {
    prisma.ticket.findFirst = original;
  }
});

test("ticket investigation keeps the timeline scoped to direct Movidesk and Azure links", async (t) => {
  const { prisma } = await import("../src/database/prisma");
  const { GlobalController } = await import("../src/controllers/GlobalController");
  const { SimerMapService } = await import("../src/services/SimerMapService");
  const { SystemRuleService } = await import("../src/services/SystemRuleService");

  const target = {
    ...ticket, movideskId: 8100, subject: "Títulos do borderô sem baixa", category: "Problema",
    serviceThirdLevel: "Financeiro", status: "Fechado", cause: "Não identificada", taskNumber: 999,
    createdDate: new Date("2026-09-01T10:00Z"), firstResponseDate: new Date("2026-09-01T11:00Z"),
    closedDate: new Date("2026-09-10T10:00Z"), lastUpdate: new Date("2026-09-10T10:00Z"),
  };
  const tickets = [
    target,
    { ...target, movideskId: 8101, subject: "Baixa do título em borderô", taskNumber: 51 },
    { ...target, movideskId: 8102, subject: "Atualizar cadastro de pagamentos", taskNumber: null },
    { ...target, movideskId: 8103, ownerTeam: "Produto" },
  ];
  const workItems = [
    { ...task, id: 41, movideskTicket: 8100, title: "Corrigir a baixa no Financeiro", state: "Fechado", azureCreatedAt: new Date("2026-09-02T10:00Z"), azureClosedAt: new Date("2026-09-07T13:00Z"), deliveredVersion: "7.18.42-rc" },
    { ...task, id: 42, participantMovideskTickets: ",7000,8100,8101,", title: "Apoiar investigação no Financeiro", azureCreatedAt: new Date("2026-09-03T10:00Z") },
    { ...task, id: 43, participantMovideskTickets: ",18100,", title: "Atendimento com número parecido" },
    { ...task, id: 51, movideskTicket: 8101, title: "Tarefa do segundo caso", azureCreatedAt: new Date("2026-09-04T10:00Z"), azureClosedAt: new Date("2026-09-08T13:00Z") },
    { ...task, id: 999, client: "FORA DA CARTEIRA", movideskTicket: 8100, title: "Tarefa fora do escopo" },
  ];
  const knowledge = { id: 17, title: "Divergência na baixa", client: target.client, movideskTicket: "8100", azureWorkItem: "41" };
  const originalTicket = prisma.ticket.findFirst;
  const originalTickets = prisma.ticket.findMany;
  const originalWorkItems = prisma.azureWorkItem.findMany;
  const originalKnowledge = prisma.$queryRaw;
  t.after(() => {
    prisma.ticket.findFirst = originalTicket;
    prisma.ticket.findMany = originalTickets;
    prisma.azureWorkItem.findMany = originalWorkItems;
    prisma.$queryRaw = originalKnowledge;
  });
  prisma.ticket.findFirst = (async ({ where }: { where: unknown }) => tickets.find(item => matches(item, where)) ?? null) as typeof originalTicket;
  prisma.ticket.findMany = (async ({ where }: { where: unknown }) => tickets.filter(item => matches(item, where))) as typeof originalTickets;
  prisma.azureWorkItem.findMany = (async ({ where }: { where: unknown }) => workItems.filter(item => matches(item, where))) as typeof originalWorkItems;
  prisma.$queryRaw = (async () => [knowledge]) as typeof originalKnowledge;
  t.mock.method(SimerMapService.prototype, "context", async (text: string) => {
    assert.match(text, /Corrigir a baixa no Financeiro/);
    assert.doesNotMatch(text, /Tarefa do segundo caso/);
    return [];
  });
  t.mock.method(SystemRuleService.prototype, "search", async () => { throw new Error("Regras indisponíveis"); });

  const controller = new GlobalController();
  let result: any;
  const response = { status() { return this; }, json(payload: unknown) { result = payload; return this; } };
  await controller.investigate({ query: { q: "#8100" }, auth: { role: "ADMIN" } } as any, response as any);

  assert.deepEqual(result.similar.map((item: { movideskId: number }) => item.movideskId), [8101]);
  assert.deepEqual(result.workItems.map((item: { id: number; direct: boolean }) => [item.id, item.direct]), [[41, true], [42, true], [51, false]]);
  assert.deepEqual(result.workItems[1].linkedTicketIds, [8100, 8101]);
  assert.deepEqual(result.knownProblems, [knowledge]);
  assert.deepEqual(result.referencesUnavailable, ["Regras do Sistema"]);
  assert.equal(result.summary.missingTask, true);
  assert.equal(result.diagnosticPlan[0].key, "knowledge");
  assert.deepEqual(result.timeline.map((entry: { kind: string }) => entry.kind), [
    "ticket-opened", "ticket-first-response", "azure-created", "azure-created", "azure-closed", "ticket-closed",
  ]);
  assert.equal(result.timeline[2].status, undefined);
  assert.equal(result.timeline[4].version, "7.18.42-rc");
  assert.ok(result.timeline.every((entry: { path: string }) => !entry.path.endsWith("task=51")));

  await controller.investigate({ query: { q: "8100" }, auth: { role: "ANALISTA", permissions: ["tickets"] } } as any, response as any);
  assert.deepEqual(result.knownProblems, []);
  assert.equal(result.knownProblemCandidate.eligible, false);
});

test("Azure client names from the September export preserve the strict portfolio", () => {
  for (const [alias, canonical] of [
    ["COOPERATIVA BOM JESUS - LAPA-PR", "BOM JESUS COOPERATIVA AGROINDUSTRIAL - LAPA-PR"],
    ["COOPERATIVA AGROPECUARIA COMAG", "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR"],
  ]) {
    assert.equal(resolveSimerClient(alias), canonical);
    assert.equal(matches({ ...task, client: alias }, azureOperationalScope()), true);
    assert.equal(matches({ ...task, client: alias, createdByName: "Renan Stein" }, azureOperationalScope()), false);
    assert.equal(resolveSimerClient(`${alias} OUTRO CLIENTE`), null);
    assert.equal(matches({ ...task, client: `${alias} OUTRO CLIENTE` }, azureOperationalScope()), false);
  }
});

test("Azure client filters match registered primary aliases and complete participant names", async () => {
  const { prisma } = await import("../src/database/prisma");
  const { AzureWorkItemService } = await import("../src/services/AzureWorkItemService");
  const originalFindMany = prisma.azureWorkItem.findMany;
  const originalCount = prisma.azureWorkItem.count;
  const originalTransaction = prisma.$transaction;
  const evolution = { ...task, workItemType: "Evolução", participantClients: null };
  const rows = [
    { ...evolution, id: 1, client: "COOPERATIVA BOM JESUS - LAPA-PR" },
    { ...evolution, id: 2, client: SIMER_CLIENTS[3], participantClients: "CAMP\nBOM JESUS" },
    { ...evolution, id: 3, client: SIMER_CLIENTS[2], participantClients: "CAMP; COOPERATIVA BOM JESUS - LAPA-PR" },
    { ...evolution, id: 4, client: SIMER_CLIENTS[3], participantClients: SIMER_CLIENTS[0] + " OUTRO CLIENTE" },
    { ...evolution, id: 5, client: "OUTRO CLIENTE", participantClients: "BOM JESUS" },
    { ...evolution, id: 6, createdByName: "PRODUTO" },
  ];
  const matchingRows = ({ where }: { where: unknown }) => rows.filter(row => matches(row, where));
  prisma.azureWorkItem.findMany = (async (args: Parameters<typeof matchingRows>[0]) => matchingRows(args)) as typeof originalFindMany;
  prisma.azureWorkItem.count = (async (args: Parameters<typeof matchingRows>[0]) => matchingRows(args).length) as typeof originalCount;
  prisma.$transaction = ((queries: Promise<unknown>[]) => Promise.all(queries)) as typeof originalTransaction;
  try {
    const service = new AzureWorkItemService();
    for (const client of [SIMER_CLIENTS[0], "BOM JESUS"]) {
      const result = await service.list({ type: "Evolução", client });
      assert.equal(result.total, 3);
      assert.deepEqual(result.items.map(item => item.id), [1, 2, 6]);
    }
  } finally {
    prisma.azureWorkItem.findMany = originalFindMany;
    prisma.azureWorkItem.count = originalCount;
    prisma.$transaction = originalTransaction;
  }
});

test("Evolution filter options include the production SIMER portfolio with an empty dataset", async () => {
  const { prisma } = await import("../src/database/prisma");
  const { AzureWorkItemService } = await import("../src/services/AzureWorkItemService");
  const original = prisma.azureWorkItem.findMany;
  prisma.azureWorkItem.findMany = (async () => []) as typeof original;
  try {
    const options = await new AzureWorkItemService().filters("Evolução");
    assert.deepEqual(options.clients, [...PRODUCTION_CLIENTS]);
  } finally {
    prisma.azureWorkItem.findMany = original;
  }
});

test("Evolution coverage reconciles the unfiltered list, the local scope and Azure IDs", async () => {
  const { prisma } = await import("../src/database/prisma");
  const { AzureWorkItemService } = await import("../src/services/AzureWorkItemService");
  const originalFindMany = prisma.azureWorkItem.findMany;
  const originalCount = prisma.azureWorkItem.count;
  const originalTransaction = prisma.$transaction;
  const evolution = { ...task, workItemType: "Evolução" };
  const supportEvolutions = Array.from({ length: 16 }, (_, index) => ({ ...evolution, id: index + 1 }));
  supportEvolutions[0]!.workItemType = "EVOLUÇÃO";
  const rows = [
    ...supportEvolutions,
    { ...evolution, id: 17, createdByName: "PRODUTO", client: "OUTRO CLIENTE" },
    { ...evolution, id: 18, createdByName: "PRODUTO" },
    { ...evolution, id: 19, client: null, participantClients: "BOM JESUS" },
    { ...task, id: 20 },
    { ...evolution, id: 21, createdByName: null },
  ];
  const matchingRows = (where: unknown) => rows.filter((row) => matches(row, where));
  prisma.azureWorkItem.findMany = (async ({ where, skip = 0, take }: { where: unknown; skip?: number; take?: number }) =>
    matchingRows(where).slice(skip, take === undefined ? undefined : skip + take)) as typeof originalFindMany;
  prisma.azureWorkItem.count = (async ({ where }: { where: unknown }) => matchingRows(where).length) as typeof originalCount;
  prisma.$transaction = ((queries: Promise<unknown>[]) => Promise.all(queries)) as typeof originalTransaction;
  try {
    const service = new AzureWorkItemService();
    const list = await service.list({ type: "Evolução", pageSize: 10, page: 2 });
    assert.equal(list.total, 18);
    assert.deepEqual(list.items.map(item => item.id), [11, 12, 13, 14, 15, 16, 18, 21]);
    const local = { synchronized: 20, eligible: 18, outsidePortfolio: 2 };
    const azureIds = [...supportEvolutions.map(({ id }) => id), 17, 18, 20, 21, 99];
    assert.deepEqual(await service.evolutionCoverage(azureIds), {
      ...local,
      azure: { total: 21, missingFromLocal: 2 },
    });
    assert.deepEqual(await service.evolutionCoverage(null), { ...local, azure: null });
    assert.deepEqual(await service.evolutionCoverage([]), { ...local, azure: { total: 0, missingFromLocal: 0 } });
  } finally {
    prisma.azureWorkItem.findMany = originalFindMany;
    prisma.azureWorkItem.count = originalCount;
    prisma.$transaction = originalTransaction;
  }
});

test("carteiras disjuntas e virada de produção da COMAG no horário de Brasília", () => {
  for (const [client, date, production] of [
    ["COMAG", new Date(COMAG_PRODUCTION_START.getTime() - 1), false],
    ["COMAG", COMAG_PRODUCTION_START, true],
    ["CAMP", COMAG_PRODUCTION_START, false],
    ["COAGRO", COMAG_PRODUCTION_START, false],
    ["COOAZUL", COMAG_PRODUCTION_START, false],
    ["COOPERMUTUM", COMAG_PRODUCTION_START, false],
    ["COPERMUTUM", COMAG_PRODUCTION_START, false],
    ["COAP", COMAG_PRODUCTION_START, true],
    ["BOM JESUS", COMAG_PRODUCTION_START, true],
    ["COPERAMA", COMAG_PRODUCTION_START, true],
  ] as const) {
    const row = { ...ticket, client, createdDate:date, owner: null };
    assert.equal(matches(row, movideskDashboardScope()), production, client);
    assert.equal(matches(row, movideskDashboardScope("implementation")), !production, client);
    assert.equal(matches({ ...task, client, azureCreatedAt:date }, azureOperationalScope()), production, client);
  }
});
test("salvaguarda de Coordenação e tickets abertos pela equipe em nome do cliente", () => {
  const coordination = { ...ticket, ownerTeam:"SUPORTE SIMER | COORDENAÇÃO" };
  assert.ok(matches(coordination, movideskDashboardScope()));
  assert.equal(matches({...coordination, owner:"WELLINGTON ALVES GOLD"}, movideskDashboardScope()), false);
  assert.ok(matches({...coordination, owner:null, movideskId:839948}, movideskDashboardScope()));
  assert.ok(matches({...ticket, owner:null, ownerTeam:"SUPORTE SIMER | BDS", createdBy:SUPPORT_ANALYSTS[0]}, movideskDashboardScope()));
});

test("carteira combinada contém exatamente produção e implantação em tickets e tarefas", () => {
  const before = new Date(COMAG_PRODUCTION_START.getTime() - 1);
  for (const client of [...SIMER_CLIENTS, "COMAG", "COAGRO", "SIAGRI SISTEMAS", "OUTRO"]) {
    for (const date of [before, COMAG_PRODUCTION_START]) {
      for (const data of [{}, { isDeleted: true }, { ticketType: 1 }, { ownerTeam: "Produto" }]) {
        const row = { ...ticket, ...data, client, createdDate: date };
        const phases = (["production", "implementation"] as const).filter(p => matches(row, movideskDashboardScope(p)));
        assert.equal(matches(row, movideskDashboardScope("all")), phases.length === 1);
      }
      const row = { ...task, client, azureCreatedAt: date };
      assert.equal(matches(row, azureOperationalScope("all")),
        matches(row, azureOperationalScope("production")) || matches(row, azureOperationalScope("implementation")));
    }
  }
  assert.equal(parsePortfolio(undefined), "production");
  assert.equal(parsePortfolio("all"), "all");
  assert.equal(parsePortfolio(["all"]), null);
  assert.equal(parsePortfolio("unknown"), null);
});

test("André Dias integra o Suporte N1 nas consultas da operação", () => {
  const owner = "ANDRÉ LUIS DE LIMA DIAS";
  assert.ok(SUPPORT_ANALYSTS.includes(owner));
  assert.deepEqual(Object.entries(SUPPORT_TEAMS).filter(([, members]) => (members as readonly string[]).includes(owner)).map(([team]) => team), ["Suporte N1"]);
  assert.ok(matches({ ...ticket, owner, ownerTeam: "SUPORTE SIMER | N1" }, movideskDashboardScope()));
});

test("a consulta de produção e a classificação dos Indicadores aceitam os mesmos casos", async () => {
  const { parameters, scope } = await import("../src/domain/SupportIndicators");
  const cfg = parameters();
  const valid = { ...ticket, movideskId: 123 };
  const coordination = { ownerTeam: "SUPORTE SIMER | Coordenação", owner: "Wellington Gold" };
  for (const [patch, expected] of [
    [{ owner: null, ownerTeam: "SUPORTE SIMER | Especial" }, true],
    [{ ownerTeam: "SIMER | Suporte N3" }, false],
    [{ ownerTeam: "SUPORTE SIMER - Insumos" }, false],
    [{ ownerTeam: "SUPORTE SIMER | IMPLANTAÇÃO" }, false],
    [coordination, false],
    [{ ...coordination, owner: null }, true],
    [{ ...coordination, owner: "Novo integrante" }, true],
    [{ ...coordination, movideskId: 839948 }, true],
    [{ client: "COMAG", createdDate: new Date(+COMAG_PRODUCTION_START - 1) }, false],
    [{ client: "COMAG", createdDate: COMAG_PRODUCTION_START }, true],
  ] as const) {
    const row = { ...valid, ...patch };
    assert.equal(matches(row, movideskDashboardScope()), expected);
    assert.equal(Boolean(scope(row, cfg)), expected);
  }
  assert.equal(matches({ ...valid, client: "CAMP", ownerTeam: "SIMER | Suporte N3" }, movideskDashboardScope("implementation")), true);
});

test("configuração de clientes é compartilhada, sem alterar o escopo da implantação", async () => {
  const { parameters, scope } = await import("../src/domain/SupportIndicators");
  const previous = process.env.INDICATORS_CLIENTS;
  const before = movideskDashboardScope("implementation");
  try {
    process.env.INDICATORS_CLIENTS = "COAP; COMAG";
    const cfg = parameters();
    for (const client of ["COAP", "COAP - SORRISO-MT", "COMAG", "BOM JESUS", "COPERAMA"]) {
      const row = { ...ticket, movideskId: 50, client, createdDate: COMAG_PRODUCTION_START };
      assert.equal(matches(row, movideskDashboardScope()), Boolean(scope(row, cfg)));
    }
    assert.deepEqual(movideskDashboardScope("implementation"), before);
  } finally {
    if (previous === undefined) delete process.env.INDICATORS_CLIENTS;
    else process.env.INDICATORS_CLIENTS = previous;
  }
});

test("um projeto só integra o Suporte após a virada cadastrada, sem sobrepor a implantação", async () => {
  const { applyProjectScope, resolveSimerClient } = await import("../src/domain/OperationalScope");
  const { parameters, scope } = await import("../src/domain/SupportIndicators");
  const client = resolveSimerClient("CAMP")!;
  try {
    applyProjectScope([{ client, live: "2027-01-04" }]);
    const cfg = parameters();
    for (const offset of [-1, 0]) {
      const row = { ...ticket, movideskId: 500, client, createdDate: new Date(Date.parse("2027-01-04T03:00:00Z") + offset) };
      assert.equal(matches(row, movideskDashboardScope()), offset === 0);
      assert.equal(Boolean(scope(row, cfg)), offset === 0);
      assert.equal(matches(row, movideskDashboardScope("implementation")), offset < 0);
    }
  } finally {
    applyProjectScope([]);
  }
});

import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import type { Response } from "express";
import { prisma } from "../src/database/prisma";
import { editPortfolio, initialPortfolio, phaseAt, restorePortfolio, validProfile, visiblePortfolio, visibleProjects } from "../src/domain/Implementation";
import { COOPERMUTUM, applyProjectScope, azureOperationalScope, implementationLinkQuery, portfolioTicketScope,
  PRODUCTION_CLIENTS, resolveSimerClient, SIMER_CLIENT_SCOPE_NAMES } from "../src/domain/OperationalScope";
import { implementationView, linkProjectTasks, projectTickets, savePortfolio } from "../src/services/ImplementationService";
import { implementationBoundary } from "../src/routes/implementation.routes";
import type { AuthenticatedRequest } from "../src/middlewares/authMiddleware";

const consultant = { role: "ANALISTA", userId: 7, permissions: ["implementation-consultant"] };
const lead = { role: "COORDENADOR", userId: 9, permissions: ["implementation-lead"] };
const now = new Date("2026-12-17T16:20:00Z");
const users = [{ id: 7, name: "Test", movideskOwnerName: "Ana Lima" }];
function setup() {
  const c = initialPortfolio();
  c.projects[0]!.consultants = [7];
  c.teams = ["SIMER | IMPLANTAÇÃO"];
  return c;
}
function mock(t: TestContext, model: object, method: string, result: unknown) {
  const original = Reflect.get(model, method);
  const methodMock = t.mock.fn(async (_input: unknown) => {
    const query = _input as {select?:{actions?:{take?:number}}};
    if(model===prisma.ticket && method==="findMany" && query?.select?.actions?.take===1) return [];
    return result;
  });
  Reflect.set(model, method, methodMock);
  t.after(() => { Reflect.set(model, method, original); });
  return methodMock;
}
test("coordenação consulta a carteira e consultores veem apenas projetos vinculados", async () => {
  assert.equal(visibleProjects(setup(), consultant).length, 1);
  assert.equal(visibleProjects(setup(), { ...lead, permissions: null }).length, 6);
  assert.equal(visibleProjects(setup(), lead).length, 6);
  assert.equal(validProfile(["implementation-lead", "knowledge", "implementation-production"]), true);
  for (const permissions of [["implementation-production"], ["implementation-lead", "tickets"], ["implementation-consultant", "implementation-lead"]])
    assert.equal(validProfile(permissions), false);
  await assert.rejects(implementationView({ ...consultant, permissions: null }), /Perfil/);
  await assert.rejects(savePortfolio(consultant, setup()), /leitura/);
});
test("barreira preserva chat comum e bloqueia pesquisa global, incidentes e relatórios", () => {
  function check(path: string, user = consultant) {
    let code = 0;
    const res = { status(n: number) { code = n; return this; }, json() {} } as unknown as Response;
    implementationBoundary({ path, auth: user } as unknown as AuthenticatedRequest, res, () => { code = 200; });
    return code;
  }
  for (const path of ["/tickets", "/users", "/global/search", "/chat/context", "/CHAT/channels/19/context", "/reports", "/dashboard/summary", "/global/calendar/admin"])
    assert.equal(check(path), 403);
  assert.equal(check("/knowledge/search", { ...consultant, permissions: [...consultant.permissions, "knowledge"] }), 200);
  for(const path of ["/knowledge/search","/global/calendar","/global/calendar/weather","/notifications/meetings","/chat/channels/123/messages"])
    assert.equal(check(path),200);
  assert.equal(check("/tickets", { ...consultant, permissions: ["tickets"] }), 200);
});
test("liderança ajusta progresso, nunca concede acessos nem altera datas de corte", () => {
  const input = setup();
  Object.assign(input.projects[0]!, { consultants: [20], lead: 4, start: "2026-03-10", live: "2026-03-21", progress: 63, notes: " Em validação " });
  input.teams = ["Outro"];
  const c = editPortfolio(setup(), input, false, [7], now);
  assert.deepEqual(c.projects[0], { ...setup().projects[0], progress: 63, notes: "Em validação" });
  assert.deepEqual(c.teams, setup().teams);
  assert.throws(() => editPortfolio(c, input, true, [7], now), /carteira mudou/);
  assert.throws(() => editPortfolio(setup(), input, true, [7], now), /usuários/);
});
test("projetos recusam duplicatas, datas inválidas e alterações históricas da COMAG", () => {
  for (const patch of [{ progress: 101 }, { live: "2026-12-18" }, { forecast: "2026-02-30" }, { start: "2026-10-22", live: "2026-01-01" }]) {
    const input = setup();
    Object.assign(input.projects[0]!, patch);
    assert.throws(() => editPortfolio(setup(), input, true, [7], now));
  }
  const input = setup();
  input.projects.find(p => p.client === resolveSimerClient("COMAG"))!.live = "";
  assert.throws(() => editPortfolio(setup(), input, true, [7], now), /COMAG/);
  const duplicate = setup();
  duplicate.projects.push({ ...input.projects[0]!, client: "CAMP" });
  assert.throws(() => editPortfolio(setup(), duplicate, true, [7], now), /duplicada/);
});
test("virada efetiva em Brasília separa tickets e Azure sem mover o histórico", () => {
  const input = setup();
  const p = input.projects[0]!;
  p.forecast = "2026-12-10";
  assert.equal(phaseAt(p, now), "implementation");
  p.live = "2026-12-11";
  assert.equal(phaseAt(p, new Date("2026-12-11T02:59:59.999Z")), "implementation");
  assert.equal(phaseAt(p, new Date("2026-12-11T03:00:00Z")), "production");
  input.projects.push({ ...p, client: "TESTE INDUSTRIA", live: "" });
  try {
    applyProjectScope(editPortfolio(setup(), input, true, [7], now).projects);
    assert.ok(SIMER_CLIENT_SCOPE_NAMES.includes("TESTE INDUSTRIA"));
    assert.equal(resolveSimerClient("teste industria"), "TESTE INDUSTRIA");
    assert.ok(PRODUCTION_CLIENTS.includes(p.client));
    assert.equal(implementationLinkQuery("CAMP", now), "");
    assert.ok(implementationLinkQuery("CAMP", new Date("2026-12-10")));
    for (const scope of [portfolioTicketScope, azureOperationalScope]) {
      assert.match(JSON.stringify(scope("production")), /"gte":"2026-12-11T03:00:00/);
      assert.match(JSON.stringify(scope("implementation")), /"lt":"2026-12-11T03:00:00/);
    }
  } finally { applyProjectScope(initialPortfolio().projects); }
});
const ticket = { id:1, movideskId: 912345, client: "CAMP", createdDate: now, ownerTeam: "SUPORTE SIMER | N2", service: "SIMER",
  status: "Em andamento", baseStatus: "InAttendance", urgency: "Crítica", owner: "Outro", createdBy: "ANA LIMA", taskNumber: 100,
  ownerHistories: [{ ownerTeam: "SIMER | Implantação", ownerName: "Ana Lima" }], actions: [{ createdByName: "Ana Lima" }],
  slaSolutionDueDate: new Date("2026-12-17T03:01:00Z") };
test("participação em várias fontes não duplica atendimento ou task e exclui produtos alheios", () => {
  const rows = [{ ...ticket, createdDate: new Date("2026-12-16T16:20Z") }, { ...ticket, client: "COAP" }, { ...ticket, service: "CLOVER" }, { ...ticket, client: "COMAG" }];
  const tickets = projectTickets(rows as Parameters<typeof projectTickets>[0], setup(), users, false, now);
  assert.equal(tickets.length, 1);
  assert.deepEqual(tickets[0]!.participants, [7]);
  assert.deepEqual(tickets[0]!.assigned, []);
  assert.ok(tickets[0]!.team && tickets[0]!.support && tickets[0]!.critical && tickets[0]!.overdue);
  assert.equal(projectTickets(rows as Parameters<typeof projectTickets>[0], setup(), users, true, now).length, 2);
  const task = { id: 100, client: "CAMP", state: "Em andamento", azureCreatedAt: now, movideskTicket: ticket.movideskId,
    participantMovideskTickets: "912345, 111111" };
  const tasks = linkProjectTasks([task, { ...task, id: 101, client: "COMAG" }] as Parameters<typeof linkProjectTasks>[0], tickets, setup(), false);
  assert.deepEqual(tasks.map(t => t.linked), [[912345]]);
  assert.deepEqual(tickets[0]!.tasks, [100]);
  assert.equal(tickets[0]!.development, true);
});
test("consulta restrita limita a busca e não devolve usuários alheios, ações ou histórico bruto", async t => {
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(setup()) });
  mock(t, prisma.user, "findMany", [...users, { id: 8, name: "Outro" }]);
  const query = mock(t, prisma.ticket, "findMany", [ticket, { ...ticket, client: "COAGRO" }]);
  mock(t, prisma.azureWorkItem, "findMany", []);
  const result = await implementationView(consultant);
  assert.equal(result.tickets.length, 1);
  assert.deepEqual(result.users, users);
  assert.doesNotMatch(JSON.stringify(query.mock.calls[0]!.arguments[0]), /COAGRO|COMAG/);
  assert.doesNotMatch(JSON.stringify(result), /ownerHistories|actions|COAGRO/);
});
test("salvamento concorrente não sobrescreve outra revisão", async t => {
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(setup()) });
  mock(t, prisma.user, "findMany", users);
  mock(t, prisma.systemSetting, "updateMany", { count: 0 });
  await assert.rejects(savePortfolio(lead, setup()), /simultânea/);
});

const allocation = {
  projeto: "Projeto exemplo", produto: "SIMER", modalidade: "Presencial", previsao: "01/02/2027",
  chegada: "02/02/2027", consultores: "Pessoa A", apoio: "Pessoa B", importacao: "Pessoa C", vinculo: setup().projects[0]!.client,
};

test("escala respeita vínculos e mantém frentes distintas sem conceder acesso por nome", () => {
  const input = { ...setup(), schedule: [allocation,
    { ...allocation, produto: "AGROSYS", vinculo: "" },
    { ...allocation, projeto: "Pendente", produto: "A confirmar", vinculo: "", previsao: "20/12" },
  ] };
  const updated = editPortfolio(setup(), input, false, [7], now);
  assert.deepEqual(updated.projects, setup().projects);
  assert.deepEqual(visiblePortfolio(updated, consultant).schedule, [allocation]);
  assert.deepEqual(visiblePortfolio(updated, { ...consultant, userId: 20 }).schedule, []);
  assert.deepEqual(visiblePortfolio(updated, lead).schedule, input.schedule);
  const otherEdit = { ...setup(), revision: updated.revision };
  assert.deepEqual(editPortfolio(updated, otherEdit, true, [7], now).schedule, input.schedule);
});
test("escala rejeita datas impossíveis, vínculos inválidos e duplicidades", () => {
  for (const patch of [{ chegada: "31/04" }, { previsao: "29/02/2027" }, { produto: "AGROSYS" }, { vinculo: "Cliente ausente" }]) {
    assert.throws(() => editPortfolio(setup(), { ...setup(), schedule: [{ ...allocation, ...patch }] }, true, [7], now));
  }
  assert.throws(() => editPortfolio(setup(), { ...setup(), schedule: [allocation, allocation] }, true, [7], now), /duplicado/);
});
test("a API retém alocações não vinculadas mesmo quando existem outros projetos na carteira", async t => {
  const schedule = [allocation, { ...allocation, projeto: "Reservado", vinculo: "" }];
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify({ ...setup(), schedule }) });
  mock(t, prisma.user, "findMany", users);
  mock(t, prisma.ticket, "findMany", []);
  mock(t, prisma.azureWorkItem, "findMany", []);
  assert.deepEqual((await implementationView(consultant)).config.schedule, [allocation]);
  await assert.rejects(savePortfolio(consultant, { ...setup(), schedule: [] }), /leitura/);
});

test("o administrador e a coordenação do Suporte veem a Central mesmo com permissões personalizadas", async t => {
  const schedule = [allocation, { ...allocation, projeto: "Planejamento", vinculo: "" }];
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify({ ...setup(), schedule }) });
  mock(t, prisma.user, "findMany", users);
  mock(t, prisma.ticket, "findMany", []);
  mock(t, prisma.azureWorkItem, "findMany", []);
  for (const permissions of [null, [], ["dashboard"], ["coordination"]]) {
    const coordinator = { ...lead, permissions };
    const view = await implementationView(coordinator);
    assert.equal(view.config.projects.length, 6);
    assert.equal(view.config.schedule?.length, 2);
    assert.equal(view.production, false);
    await assert.rejects(savePortfolio(coordinator, setup()), /leitura/);
    const admin = await implementationView({ ...coordinator, role: "ADMIN" });
    assert.equal(admin.config.projects.length, 6);
    assert.equal(admin.production, true);
  }
  const limited = await implementationView({ ...consultant, role: "COORDENADOR" });
  assert.equal(limited.config.projects.length, 1);
  assert.equal(limited.config.schedule?.length, 1);
  await assert.rejects(implementationView({ ...consultant, permissions: ["coordination"] }), /Perfil/);
});

test("busca global encontra Implantação apenas para administração e coordenação do Suporte", async t => {
  mock(t, prisma, "$queryRaw", []);
  const { GlobalController } = await import("../src/controllers/GlobalController");
  const controller = new GlobalController();
  mock(t, prisma.systemSetting, "findUnique", {value:JSON.stringify(setup())});
  mock(t, prisma.ticket, "findMany", []);
  mock(t, prisma.azureWorkItem, "findMany", []);
  for (const role of ["COORDENADOR", "ADMIN", "ANALISTA"]) {
    for (const q of ["implantacao", "Implantação", "go live"]) {
      const req = { auth: { role, permissions: [] }, query: { q } } as unknown as AuthenticatedRequest;
      let items: { path: string }[] = [];
      await controller.search(req, { json(value: { items: typeof items }) { items = value.items; } } as unknown as Response);
      assert.equal(items.some(item => item.path === "/implantacao"), role !== "ANALISTA");
    }
  }
});

test("Coopermutum é um projeto SIMER de implantação com duas grafias aceitas", () => {
  const config = initialPortfolio();
  assert.equal(config.projects.filter(p => p.client === COOPERMUTUM).length, 1);
  assert.equal(resolveSimerClient("Copermutum"), COOPERMUTUM);
  assert.equal(resolveSimerClient("Coopermutum"), COOPERMUTUM);
  assert.equal(resolveSimerClient("OUTRA COOPERMUTUM"), null);
  assert.ok(!PRODUCTION_CLIENTS.includes(COOPERMUTUM));
  const rows = ["COOPERMUTUM", "COPERMUTUM"].map((client, i) => ({ ...ticket, client, movideskId: i + 1 }));
  rows.push({ ...ticket, client: COOPERMUTUM, service: "AGROSYS" });
  const tickets = projectTickets(rows as Parameters<typeof projectTickets>[0], config, users, false, now);
  const tasks = ["SIMER", "AGROSYS"].map((areaPath, i) => ({
    areaPath, client: COOPERMUTUM, azureCreatedAt: now, id: i + 1, state: "Em andamento",
  }));
  assert.deepEqual(linkProjectTasks(tasks as Parameters<typeof linkProjectTasks>[0], tickets, config, false).map(t => t.id), [1]);
  assert.deepEqual(tickets.map(t => t.client), [COOPERMUTUM, COOPERMUTUM]);
  const duplicate = initialPortfolio();
  duplicate.projects.push({ ...duplicate.projects[0]!, client: "COPERMUTUM" });
  assert.throws(() => editPortfolio(config, duplicate, true, [], now), /duplicada/);
});

test("carteira antiga recupera a escala SIMER sem antecipar a virada ou liberar acesso", async t => {
  const projects = setup().projects.filter(p => p.client !== COOPERMUTUM);
  const simer = { ...allocation, projeto: "COPERMUTUM", previsao: "19/06/2027", vinculo: "" };
  const schedule = [simer, { ...simer, produto: "AGROSYS" }];
  const old = { ...setup(), revision: "antes", projects, schedule };
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(old) });
  mock(t, prisma.user, "findMany", users);
  const tickets = mock(t, prisma.ticket, "findMany", []);
  const tasks = mock(t, prisma.azureWorkItem, "findMany", []);
  const { config } = await implementationView(lead);
  const p = config.projects.find(item => item.client === COOPERMUTUM)!;
  assert.equal(p.forecast, "2027-06-19");
  assert.equal(p.live, "");
  assert.equal(p.lead, null);
  assert.deepEqual(p.consultants, []);
  assert.deepEqual(config.schedule?.map(a => a.vinculo), [COOPERMUTUM, ""]);
  assert.equal(config.revision, old.revision);
  assert.deepEqual(restorePortfolio(config), config);
  for (const query of [tickets, tasks]) {
    const sql = JSON.stringify(query.mock.calls[0]!.arguments[0]);
    assert.ok(sql.includes("COOPERMUTUM") && sql.includes("COPERMUTUM"));
  }
  const limited = await implementationView(consultant);
  assert.equal(limited.config.projects.some(project => project.client === COOPERMUTUM), false);
  assert.deepEqual(limited.config.schedule, []);
});

test("cadastro manual da Coopermutum conserva a configuração já definida", () => {
  const config = initialPortfolio();
  const p = config.projects.find(item => item.client === COOPERMUTUM)!;
  Object.assign(p, { client: "Copermutum", consultants: [7], notes: "Teste", forecast: "2027-08-20" });
  const restored = restorePortfolio({ ...config, schedule: [{ ...allocation, projeto: "COPERMUTUM", vinculo: "Copermutum" }] });
  assert.deepEqual(restored.projects.filter(item => item.client === COOPERMUTUM), [{ ...p, client: COOPERMUTUM }]);
  assert.equal(restored.schedule?.[0]?.vinculo, COOPERMUTUM);
});

test("título da matriz vincula ao projeto autorizado sem incluir outros clientes ou produtos", async t => {
  mock(t,prisma.systemSetting,"findMany",[]);
  const source = "SIAGRI SISTEMAS - RIO VERDE-GO (MATRIZ)";
  const base = { ...ticket, client: source, ticketType: 2, ownerTeam: "Projetos", service: null, subject: "Dados | CooperMutum" };
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(setup()) });
  mock(t, prisma.user, "findMany", users);
  const query = mock(t, prisma.ticket, "findMany", [
    base, { ...base, movideskId: 2, subject: "Importação (COOPERMUTUM)" },
    { ...base, movideskId: 3, client: "SIAGRI SISTEMAS", subject: "copermutum" },
    { ...base, subject: "CoopermutumExtra" }, { ...base, subject: "Outro" }, { ...base, ticketType: 1 },
    { ...base, client: "Outra empresa" }, { ...base, subject: "Agrosys - Coopermutum" }, { ...base, service: "CLOVER" },
  ]);
  mock(t, prisma.azureWorkItem, "findMany", []);
  const result = await implementationView(lead);
  assert.deepEqual(result.tickets.map(row => row.id), [base.movideskId, 2, 3]);
  assert.ok(result.tickets.every(row => row.client === COOPERMUTUM));
  assert.equal(result.tickets[0]!.sourceClient, source);
  assert.match(JSON.stringify(query.mock.calls[0]!.arguments[0]), /SIAGRI SISTEMAS/);
  assert.deepEqual((await implementationView(consultant)).tickets, []);
  assert.match(JSON.stringify(query.mock.calls[2]!.arguments[0]), /createdBy/);
});

const demand = { ...ticket, subject: "Consulta", category: "Melhoria", taskType: "2 - Adequação", taskStatus: "1 - Triagem" };
const evolution = { id: 100, azureCreatedAt: now, azureChangedAt: now, client: "CAMP", areaPath: "SIMER",
  state: "Concluído", workItemType: "Evolução", title: "Consulta", assignedToName: "Equipe", deliveredVersion: "1.2.3" };

test("atendimentos mantêm status próprio e o Azure prevalece sem contar três vínculos para a mesma tarefa", async t => {
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(setup()) });
  mock(t, prisma.user, "findMany", users);
  mock(t, prisma.ticket, "findMany", [demand, { ...demand, movideskId: 2, category: "Adequação fiscal", taskNumber: null },
    { ...demand, movideskId: 3, taskNumber: 999, category: "Solicitação de serviço" }]);
  mock(t, prisma.azureWorkItem, "findMany", [{ ...evolution, movideskTicket: demand.movideskId, participantMovideskTickets: ",912345,655," }]);
  const result = await implementationView(consultant);
  const [first, second, third] = result.tickets;
  assert.equal(first!.adjustment, "Melhoria");
  assert.equal(first!.status, demand.status);
  assert.ok(first!.open && !first!.development);
  assert.deepEqual(first!.tasks, [100]);
  assert.deepEqual(result.tasks[0]!.linked, [demand.movideskId]);
  assert.equal(first!.taskLinks.length, 1);
  assert.deepEqual(first!.taskLinks[0], { id: 100, source: "Azure DevOps", state: "Concluído", type: "Evolução", owner: "Equipe", deliveryScope:"Sem escopo definido",
    version: "1.2.3", changed: "2026-12-17", created: "2026-12-17", completed: null, active: false, blocked: false, done: true, nature: "evolution" });
  assert.equal(second!.adjustment, "Adequação");
  assert.deepEqual(second!.taskLinks, []);
  assert.equal(third!.adjustment, "Adequação");
  assert.equal(third!.taskLinks[0]?.source, "Movidesk");
  assert.equal(third!.taskLinks[0]?.state, "Triagem");
});

test("evoluções da matriz e participantes exibem apenas o andamento autorizado e preservam a separação entre projetos", async t => {
  mock(t,prisma.systemSetting,"findMany",[]);
  const matrix = "SIAGRI SISTEMAS";
  const coop = { ...ticket, ticketType: 2, subject: "Teste (CooperMutum)", client: matrix, category: "Serviço", taskNumber: null };
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(setup()) });
  mock(t, prisma.user, "findMany", users);
  mock(t, prisma.ticket, "findMany", [coop]);
  const task = { ...evolution, title: "Título privado", client: matrix, participantMovideskTickets: ",912345,", tags: "Produto; Adequação",
    state: "Em análise", blockedProcess: true, deliveredVersion: null };
  mock(t, prisma.azureWorkItem, "findMany", [task,
    { ...task, id: 101, client: "Terceiro", participantClients: "CAMP | Copermutum", state: "Cancelado" },
    { ...task, id: 102, client: "Terceiro", participantClients: "Outro" },
    { ...task, id: 103, areaPath: "AGROSYS" }, { ...task, id: 104, participantMovideskTickets: ",1912345," },
    { ...task, id: 105, client: null, movideskTicket: coop.movideskId, participantMovideskTickets: null }]);
  const result = await implementationView(lead);
  assert.deepEqual(result.tasks, []);
  assert.doesNotMatch(JSON.stringify(result), /Título privado|Terceiro/);
  const row = result.tickets[0]!;
  assert.equal(row.adjustment, "Adequação");
  assert.ok(row.development);
  assert.deepEqual(row.taskLinks.map(l => [l.id, l.active, l.blocked, l.done]),
    [[100,true,true,false],[101,false,false,false],[105,true,true,false]]);
  const limited = await implementationView(consultant);
  assert.deepEqual(limited.tickets, []);
  assert.deepEqual(limited.tasks, []);
});

test("distingue rótulos explícitos de menções soltas e não transforma correção em melhoria", () => {
  const base = { ...ticket, subject: "Erro após melhoria", taskNumber: null, category: "Problema" };
  const rows = [base, { ...base, subject: "[SIMER] [Melhoria] Relatório" }, { ...base, subject: "Pedido de adequação fiscal" },
    { ...base, category: "Adequação/Melhoria" }, { ...base, category: "Bug" }, base, base, base];
  const result = projectTickets(rows.map((r, i) => ({ ...r, movideskId: i + 1 })) as Parameters<typeof projectTickets>[0], setup(), users, false, now);
  const tasks = [
    { ...evolution, movideskTicket: 5, tags: "Melhoria" },
    { ...evolution, id: 101, movideskTicket: 6, title: "Melhoria no painel", tags: "Adequação" },
    { ...evolution, id: 102, movideskTicket: 7, title: "[Melhoria] Campo" },
    { ...evolution, id: 103, movideskTicket: 8, workItemType: "Correção Clientes", title: "Melhoria" },
  ];
  linkProjectTasks(tasks as Parameters<typeof linkProjectTasks>[0], result, setup(), false);
  assert.deepEqual(result.map(t => t.adjustment), [null, "Melhoria", "Adequação", "A classificar", null, "A classificar", "Melhoria", null]);
});

test("a virada não permite consultar o status de tarefa posterior através do ticket de implantação", () => {
  const config = setup();
  config.projects[0]!.live = "2026-12-12";
  const rows = [{ ...demand, createdDate: new Date("2026-12-10T10:00:00Z") }];
  const tickets = projectTickets(rows as Parameters<typeof projectTickets>[0], config, users, false, now);
  const azure = [evolution, { ...evolution, client: null }];
  assert.deepEqual(linkProjectTasks(azure as Parameters<typeof linkProjectTasks>[0], tickets, config, false), []);
  assert.equal(tickets[0]!.taskLinks[0]!.source, "Movidesk");
  assert.equal(tickets[0]!.taskLinks[0]!.state, "Triagem");
});

test("DEX SEEDS recupera a escala antiga sem inferir ano ou conceder acesso e preserva o histórico da COOAZUL", () => {
  const old = setup();
  old.projects = old.projects.filter(p => p.client !== "DEX SEEDS").map(({ pending, ...p }) => p);
  old.schedule = [{ ...allocation, projeto: "DEX", produto: "A confirmar", previsao: "16/12", vinculo: "" }];
  const config = restorePortfolio(old);
  assert.equal(resolveSimerClient("DEX"), "DEX SEEDS");
  assert.equal(config.projects.filter(p => !p.live && !p.pending).length, 4);
  assert.equal(config.projects.find(p => p.client === "DEX SEEDS")?.forecast, "");
  assert.equal(config.schedule?.[0]?.vinculo, "DEX SEEDS");
  assert.equal(config.schedule?.[0]?.produto, "SIMER");
  assert.equal(visibleProjects(config, consultant).length, 1);
  assert.deepEqual(restorePortfolio(config), config);
  const updated = editPortfolio(config, { ...config, projects: config.projects.map(p => ({...p, pending: false})) }, true, [7], now);
  assert.equal(restorePortfolio(updated).projects.some(p => p.pending), false);
});

test("carteira de produção exige autorização de liderança e nunca entra nos projetos editáveis", async t => {
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(setup()) });
  mock(t, prisma.user, "findMany", users);
  mock(t, prisma.ticket, "findMany", [{...ticket, client: "COAP"}]);
  mock(t, prisma.azureWorkItem, "findMany", [{...evolution, client: "COAP"}]);
  for (const user of [lead, { ...consultant, permissions: [...consultant.permissions, "implementation-production"] }]) {
    const view = await implementationView(user);
    assert.deepEqual(view.productionProjects, []);
    assert.deepEqual(view.tickets, []);
    assert.deepEqual(view.tasks, []);
  }
  const view = await implementationView({ ...lead, permissions: [...lead.permissions, "implementation-production"] });
  assert.equal(view.productionProjects.length, 3);
  assert.equal(view.config.projects.some(p => p.client === resolveSimerClient("COAP")), false);
  assert.deepEqual(view.tickets.map(t => t.phase), ["production"]);
  assert.deepEqual(view.tasks.map(t => t.phase), ["production"]);
  assert.deepEqual(view.tickets[0]!.tasks, [100]);
});

test("a lista identifica a equipe sem criar contas, divulgar e-mail ou alterar os vínculos de acesso", async t => {
  const config = setup();
  mock(t,prisma,"$queryRaw",[]);
  const entry = { name: "Analista de teste", owner: "", email: "a@example.test", client: "", goLive: false };
  const roster = [entry, {...entry, name:"Especialista", email:"", client: COOPERMUTUM},
    {...entry, name:"Temporário", email:"", goLive:true}];
  assert.throws(() => editPortfolio(config, { ...config, roster: [entry, entry] },true,[7]), /duplicidades/);
  const saved = editPortfolio(config, { ...config, roster }, true, [7]);
  assert.deepEqual(editPortfolio(saved, { ...saved, roster: [] }, false, [7]).roster, roster);
  assert.deepEqual(visibleProjects(saved, {...consultant,userId: 8}), []);
  mock(t, prisma.systemSetting, "findUnique", { value: JSON.stringify(saved) });
  mock(t, prisma.user, "findMany", [...users,{id:8, email:"A@EXAMPLE.TEST", name:"Teste", movideskOwnerName:"Nome Movidesk"}]);
  mock(t, prisma.ticket, "findMany", [
    {...ticket, owner:"Nome Movidesk",createdBy:"Especialista"},
    {...ticket, movideskId:2,client: COOPERMUTUM,owner:"Especialista",createdBy:"Temporário"},
  ]);
  mock(t, prisma.azureWorkItem, "findMany", []);
  const view = await implementationView(lead);
  assert.doesNotMatch(JSON.stringify(view), /example.test|Temporário/i);
  assert.deepEqual(view.tickets[0]!.assigned,[8]);
  assert.ok(!view.tickets[0]!.participants.includes(-2));
  assert.deepEqual(view.tickets[1]!.assigned,[-2]);
  assert.equal(view.tickets[1]!.team,true);
  const admin = await implementationView({...lead,role:"ADMIN"});
  assert.deepEqual(admin.config.roster,roster);
});

test("somente a administração escolhe uma liderança elegível e a troca reinicia a janela de alertas", async t => {
  const { isAlertRecipient } = await import("../src/services/ImplementationAlertService");
  const a = setup();
  const saved = editPortfolio(a, {...a,recipientId:9,alertsSince:"2000-01-01"},true,[7,9],now);
  assert.equal(saved.alertsSince,now.toISOString());
  assert.ok(isAlertRecipient(lead,saved));
  assert.ok(!isAlertRecipient({...lead,userId:10},saved));
  assert.ok(!isAlertRecipient({...consultant,userId:9},saved));
  assert.ok(!isAlertRecipient({...lead,role:"ADMIN"},saved));
  assert.equal(visiblePortfolio(saved,lead).recipientId, undefined);
  const forged = editPortfolio(saved,{...saved,recipientId:10},false,[7,9,10]);
  assert.equal(forged.recipientId,9);
  assert.equal(forged.alertsSince,saved.alertsSince);
  const next = editPortfolio(forged,{...forged,recipientId:10},true,[7,9,10],new Date(+now+2000));
  assert.ok(!isAlertRecipient(lead,next));
  assert.equal(next.alertsSince,new Date(+now+2000).toISOString());
  assert.equal(editPortfolio(next,{...next,recipientId:null},true,[7,9,10]).recipientId,undefined);
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(a)});
  mock(t,prisma.user,"findMany",[{...users[0],permissions:["implementation-consultant"],role:"ANALISTA"}]);
  await assert.rejects(savePortfolio({...lead,role:"ADMIN"},{...a,recipientId:7}),/liderança/);
});

test("alertas isolam a liderança, ignoram histórico anterior e agrupam mudanças e versões por cliente", async t => {
  mock(t,prisma.systemSetting,"findMany",[]);
  mock(t, prisma.user, "findMany", users);
  const { implementationAlerts } = await import("../src/services/ImplementationAlertService");
  const since = new Date(Date.now()-3600000);
  const before = new Date(+since-3600000);
  const recent = new Date(+since+15000);
  const config = {...setup(),recipientId:lead.userId,alertsSince:since.toISOString()};
  config.projects.find(p => p.client === resolveSimerClient("COAGRO"))!.live = "2026-01-01";
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(config)});
  const base = {...ticket,subject:"Exemplo",createdAt:recent,createdDate:recent};
  const query = mock(t,prisma.ticket,"findMany",[base,
    {...base,movideskId:2,createdDate:before},
    {...base,movideskId:3,client:"COAGRO"},
    {...base,movideskId:4,client:"COOAZUL"},
    {...base,movideskId:5,client:"COAP"},
    {...base,movideskId:6,client:"SIAGRI SISTEMAS",ticketType:2,subject:"Teste - CooperMutum",taskNumber:500},
  ]);
  const task = {...evolution,azureCreatedAt:before,azureChangedAt:recent,createdAt:before,state:"Em análise",deliveredVersion:"1.2.3, 1.2.4-rc"};
  mock(t,prisma.azureWorkItem,"findMany",[task,{...task,id:101},{...task,id:102,client:"COAGRO"},
    {...task,id:500,client:"SIAGRI SISTEMAS",title:"Reservado",deliveredVersion:null}]);
  const history = [
    {id:1,workItemId:100,field:"state",oldValue:"Aberto",newValue:"Em análise",changedAt:recent},
    {id:2,workItemId:100,field:"blockedProcess",oldValue:"false",newValue:"true",changedAt:recent},
    {id:3,workItemId:100,field:"deliveredVersion",oldValue:"1.2.3",newValue:task.deliveredVersion,changedAt:recent},
    {id:4,workItemId:101,field:"deliveredVersion",oldValue:null,newValue:task.deliveredVersion,changedAt:recent},
  ];
  const original = prisma.$queryRaw;
  const sql = t.mock.fn(async (q:any)=>{
    const text = q.sql || q[0];
    if (text.includes("NotificationPreference")) return [];
    if (text.includes("AzureWorkItemHistory")) return history;
    return [{notificationKey:"impl:9:ticket:6:open"}];
  });
  Reflect.set(prisma,"$queryRaw",sql);
  t.after(()=>{Reflect.set(prisma,"$queryRaw",original);});
  const other = await implementationAlerts({...lead,userId:99});
  assert.equal(other.notifications.length,0);
  assert.equal(query.mock.callCount(),0);
  const { notifications } = await implementationAlerts(lead);
  assert.equal(notifications.filter(n=>n.kind==="OPERATION_ALERT" && n.key.endsWith(":open")).length,2);
  assert.equal(notifications.filter(n=>n.kind==="SIMER_VERSION").length,1);
  assert.ok(notifications.some(n=>n.title.includes("1.2.4-rc")));
  assert.equal(notifications.filter(n=>n.title.includes("bloqueada")).length,1);
  assert.ok(notifications.some(n=>n.path==="/implantacao?ticket=6" && n.read));
  assert.ok(notifications.some(n=>n.path==="/implantacao?task=100"));
  assert.ok(notifications.every(n=>n.key.startsWith("impl:9:")));
  assert.doesNotMatch(JSON.stringify(notifications),/Reservado|COOAZUL|COAGRO|COAP|1\.2\.3/);
  assert.deepEqual((await implementationAlerts(lead)).notifications,notifications);
  assert.ok(sql.mock.callCount()>0);
});

test("plano mantém autoria, vínculos e histórico da entrega sem aceitar outra carteira ou revisão", async () => {
  const { changePlan, defaults } = await import("../src/services/ImplementationPlan");
  const config = setup();
  const client = config.projects[0]!.client;
  const view = { config, tickets: [{ client, phase:"implementation", id:30, taskLinks:[{id:78,version:"7.9.1"}] }], tasks:[] } as unknown as Awaited<ReturnType<typeof implementationView>>;
  const start = {revision:"0",rules:defaults,entries:[]};
  const input = { kind:"action",client,ticket:30,task:78,title:"Validar entrega",status:"Pendente",owner:"Equipe",due:"2026-12-27",
    revision:"0",portfolioRevision:config.revision,changes:[{by:44}],by:123 };
  assert.throws(()=>changePlan(start,consultant,input,view),/liderança/);
  assert.throws(()=>changePlan(start,lead,{...input,client:"Outro"},view),/Projeto/);
  assert.throws(()=>changePlan(start,lead,{...input,task:8},view),/Tarefa/);
  assert.throws(()=>changePlan(start,lead,{...input,ticket:78},view),/Atendimento/);
  assert.throws(()=>changePlan(start,lead,{...input,due:"2026-02-30"},view),/Data/);
  const result = changePlan(start,lead,input,view,now);
  assert.equal(result.entries[0]!.changes[0]!.by,lead.userId);
  assert.throws(()=>changePlan(result,lead,input,view),/mudou/);
  const next = changePlan(result,lead,{...input,id:result.entries[0]!.id,revision:result.revision,status:"Concluída"},view);
  assert.deepEqual(next.entries[0]!.changes.map(c=>c.status),["Pendente","Concluída"]);
  const delivery = {...input,kind:"delivery",version:"7.9.1",status:"Em homologação"};
  assert.throws(()=>changePlan(start,lead,{...delivery,version:"9.9"},view),/versão/);
  const first = changePlan(start,lead,delivery,view);
  const second = changePlan(first,lead,{...delivery,revision:first.revision,status:"Validada pelo cliente"},view);
  assert.equal(second.entries.length,1);
  assert.equal(second.entries[0]!.changes.length,2);
  assert.throws(()=>changePlan(start,lead,{...input,kind:"rules",rules:{...defaults,criticalDays:30}},view),/janela/);
});

test("alerta por cliente compartilhado, resumos e prazos respeitam ativação e não mostram título externo", async () => {
  const { implementationEvents } = await import("../src/services/ImplementationAlertService");
  const config=setup();
  const since = new Date("2026-12-01T00:00Z");
  const when = new Date("2026-12-14T17:00Z");
  const created = new Date("2026-12-08T17:00Z");
  const client = config.projects[0]!.client;
  config.projects[0]!.forecast="2026-12-17";
  const rows=[{...ticket,createdDate:created,createdAt:created,slaSolutionDueDate:new Date("2026-12-14T18:00Z")},
    {...ticket,createdDate:created,createdAt:created,client:"COOPERMUTUM",movideskId:912346}];
  const items=[{...evolution,client,title:"Confidencial",participantClients:"Coopermutum",azureCreatedAt:created,createdAt:created,azureChangedAt:when}];
  const tickets=projectTickets(rows as unknown as Parameters<typeof projectTickets>[0],config,[],false,when);
  const tasks=linkProjectTasks(items as unknown as Parameters<typeof linkProjectTasks>[0],tickets,config,false);
  const data={rows,items,view:{config,tickets,tasks}} as unknown as Parameters<typeof implementationEvents>[0];
  const events=implementationEvents(data,[],lead.userId,since,when);
  const versions=events.filter(e=>e.kind==="SIMER_VERSION");
  assert.equal(versions.length,2);
  assert.deepEqual(new Set(versions.map(e=>e.path)),new Set(["/implantacao?task=100","/implantacao?ticket=912346"]));
  assert.doesNotMatch(JSON.stringify(events),/Confidencial/);
  for(const part of ["Resumo diário","Resumo semanal","Prazo de solução próximo","Sem movimentação","Virada com impedimentos"])
    assert.ok(events.some(e=>e.title.includes(part)),part);
  assert.equal(implementationEvents(data,[],lead.userId,new Date(+when+1),when).length,0);
});

test("mudança na previsão conserva o horário até a próxima mudança",()=>{
  const config=setup();
  const next=editPortfolio(config,{...config,projects:config.projects.map((p,i)=>i?p:{...p,forecast:"2027-01-01"})},false,[7],now);
  assert.equal(next.projects[0]!.forecastChange?.at,now.toISOString());
  assert.deepEqual(editPortfolio(next,next,false,[7]).projects[0]!.forecastChange,next.projects[0]!.forecastChange);
});

test("liderança cria projeto, associa conta elegível e registra nome do Movidesk sem conceder acesso",async t=>{
  const config=setup();
  const item={...config.projects[0]!,client:"Carteira de Teste",consultants:[8],consultantNames:["Érica Lima"],live:"2026-12-01",lead:7};
  const input={...config,projects:[...config.projects,item]};
  assert.throws(()=>editPortfolio(config,input,false,[7,8],now,[]),/perfil de consultor/);
  const saved=editPortfolio(config,input,false,[7,8],now,[8]);
  assert.equal(saved.projects.at(-1)?.lead,null);
  assert.equal(saved.projects.at(-1)?.live,"");
  assert.equal(visibleProjects(saved,{...consultant,userId:8}).length,1);
  assert.equal(visibleProjects(saved,{...consultant,userId:9}).length,0);
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(saved)});
  mock(t,prisma.user,"findMany",[...users,{id:8,name:"Alberto",permissions:["implementation-consultant"]}]);
  mock(t,prisma.ticket,"findMany",[{...ticket,client:item.client,createdBy:" ERICA  LIMA "},{...ticket,client:item.client,movideskId:102,owner:"Érica Lima",createdBy:"Outro"}]);
  mock(t,prisma.azureWorkItem,"findMany",[]);
  try{
    const view=await implementationView(lead);
    const author=view.users.find(u=>u.name==="Érica Lima")!;
    assert.deepEqual(view.tickets[0]!.creators,[author.id]);
    assert.deepEqual(view.tickets[1]!.creators,[]);
    assert.ok(view.tickets[1]!.assigned.includes(author.id));
  }finally{applyProjectScope(config.projects);}
});

test("busca e painel lateral respeitam projetos, grafias, origem pública e corte de produção",async t=>{
  mock(t,prisma.systemSetting,"findMany",[]);
  mock(t,prisma.user,"findMany",users);
  const {implementationDetail,implementationSearch}=await import("../src/services/ImplementationLookup");
  const config=setup();
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(config)});
  const sample={...ticket,ticketType:2,subject:"Dados CooperMutum",client:"SIAGRI SISTEMAS"};
  mock(t,prisma.ticket,"findMany",[sample]);
  mock(t,prisma.azureWorkItem,"findMany",[]);
  mock(t,prisma.ticket,"findFirst",sample);
  mock(t,prisma,"$queryRaw",[]);
  const hits=await implementationSearch(lead,"copermutum");
  assert.ok(hits.some(h=>h.path.includes("cliente=COOPERMUTUM")));
  assert.ok(hits.some(h=>h.path.includes("ticket=912345")));
  assert.deepEqual(await implementationSearch(consultant,"#912345"),[]);
  await assert.rejects(implementationDetail(consultant,"ticket",912345),/indisponível/);
  await assert.rejects(implementationDetail({...lead,permissions:null,role:"ANALISTA"},"ticket",912345),/Sem acesso/);
  assert.ok((await implementationDetail(lead,"ticket",912345)).url?.endsWith("/912345"));
});

test("avisos de produção dependem da permissão e da autoria, sem confundir o responsável",async t=>{
  const {productionOpenings}=await import("../src/services/ImplementationService");
  const sample={...ticket,ticketType:2,client:"COAP",owner:"Ana Lima",createdBy:"Outro"};
  mock(t,prisma.user,"findMany",users);
  mock(t,prisma.ticket,"findMany",[sample,{...sample,movideskId:233,createdBy:"Ana Lima"}]);
  assert.deepEqual(await productionOpenings(lead,setup(),new Date(0)),[]);
  const hits=await productionOpenings({...lead,permissions:["implementation-lead","implementation-production"]},setup(),new Date(0));
  assert.deepEqual(hits.map(t=>t.id),[233]);
});

test("acompanhamento acorda na publicação e respeita intervalo explícito",async()=>{
  const live=await import("../src/jobs/ImplementationLive");
  const c=new AbortController();
  const before=live.currentRevision();
  const waiting=live.waitForChanges(before,c.signal,500);
  assert.equal(live.liveInterval(900000,"15"),900000);
  assert.equal(live.liveInterval(900000),60000);
  live.publishChanges();
  const next=await waiting;
  assert.notEqual(next,before);
  assert.equal(await live.waitForChanges(before,c.signal),next);
  const canceled=live.waitForChanges(next,c.signal);
  c.abort();
  assert.equal(await canceled,next);
});

test("o monitoramento considera um ciclo Movidesk bem-sucedido sem novos tickets",async t=>{
  const {monitoring}=await import("../src/services/ImplementationPlan");
  mock(t,prisma.systemSetting,"findUnique",null);
  mock(t,prisma.importRun,"findFirst",{finishedAt:new Date("2026-12-21T14:07Z")});
  mock(t,prisma.azureSyncRun,"findFirst",null);
  const now=new Date("2026-12-21T19:07Z");
  mock(t,prisma.auditLog,"findFirst",{createdAt:now});
  assert.equal((await monitoring(lead)).movidesk,now);
});

test("a troca de área exige confirmação do administrador para a mesma conta e versão",async t=>{
  const a=setup();
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(a)});
  const updatedAt=new Date();
  mock(t,prisma.user,"findMany",[{...users[0],role:"ANALISTA",permissions:["tickets"],updatedAt}]);
  const draft={...a,recipientId:7,enableLead:{id:7,version:updatedAt.toISOString()}};
  await assert.rejects(savePortfolio(lead,draft),/perfil alterado/);
  await assert.rejects(savePortfolio({...lead,role:"ADMIN"},{...draft,enableLead:{id:7,version:"antiga"}}),/perfil alterado/);
  await assert.rejects(savePortfolio({...lead,role:"ADMIN"},{...draft,enableLead:{id:3,version:updatedAt.toISOString()}}),/perfil alterado/);
});

test("SLA da Implantação compara os instantes, separa exclusões e não usa fechamento como resolução", () => {
  const due = new Date("2026-12-19T02:59:59Z");
  const base = { ...ticket, category: "Problema", status: "Fechado", baseStatus: "Closed",
    resolvedDate: due, dueDate: due, slaSolutionDueDate: null, closedDate: new Date("2026-12-20T14:00Z") };
  const rows = [
    base, { ...base, resolvedDate: new Date(+due + 1000), solutionSlaIndicator: "No prazo" },
    { ...base, dueDate: null, slaSolutionDueDate: due },
    { ...base, dueDate: null }, { ...base, resolvedDate: null }, { ...base, resolvedDate: new Date(+now-100) },
    ...["Adequação", " SOLICITAÇÃO ", "Solicitação de serviço"].map(category => ({ ...base, category })),
    { ...base, status: "Cancelado", baseStatus: "Canceled" },
  ].map((r,i) => ({ ...r, movideskId: 5000+i }));
  const tickets = projectTickets(rows as unknown as Parameters<typeof projectTickets>[0], setup(), users, false, now);
  assert.deepEqual(tickets.map(t => t.sla), ["within","outside","within","unmeasured","unmeasured","unmeasured",
    "excluded","excluded","excluded","unmeasured"]);
  assert.deepEqual(tickets.slice(0,2).map(t => t.completed), ["2026-12-18", "2026-12-19"]);
  assert.equal(tickets[4]?.completed, "2026-12-20");
  assert.equal(tickets[9]?.completed, null);
  assert.match(tickets[3]!.slaReason, /Prazo/);
  assert.match(tickets[4]!.slaReason, /Resolução/);
});

test("rótulo combinado não transforma evolução sem natureza em adequação ou melhoria", async () => {
  const {adjustmentOf, azureNature} = await import("../src/domain/ImplementationAdjustments");
  const base = {category:"Adequação/Melhoria",taskType:null,taskLinks:[]};
  for (const subject of ["Adequação/Melhoria - alterar relatório","[SIMER] Melhoria / Adequação - teste"]) {
    assert.equal(adjustmentOf({...base,subject}), "A classificar");
    assert.equal(azureNature({title:subject,workItemType:"Evolução",tags:null}), "evolution");
  }
  assert.equal(adjustmentOf({...base,subject:"[Melhoria] Relatório"}), "Melhoria");
});

test("configurações da Central distinguem gestão da rotina, acesso à conta e consulta de projetos", async t=>{
  const {implementationSettings,saveImplementationSettings}=await import("../src/services/ImplementationSettings");
  const manager={role:"COORDENADOR",permissions:["tickets"],userId:5};
  const admin={...manager,role:"ADMIN"};
  const people=[admin,lead,consultant,manager].map(u=>({...u,name:"Pessoa "+u.userId,id:u.userId,email:null,updatedAt:now}));
  mock(t,prisma.user,"findMany",people);
  mock(t,prisma.systemSetting,"findUnique",null);
  const draft=await implementationSettings(manager);
  assert.equal(draft.enabled,false);
  assert.deepEqual(draft.recipients.map(u=>u.id),[lead.userId]);
  assert.deepEqual((await implementationSettings(lead)).recipients.map(u=>u.id),[lead.userId]);
  assert.equal((await implementationSettings(admin)).recipients.length,3);
  for (const user of [consultant,{...consultant,role:"COORDENADOR"},{...consultant,permissions:["tickets"]}]) {
    await assert.rejects(implementationSettings(user),{statusCode:403});
    await assert.rejects(saveImplementationSettings(user,draft),{statusCode:403});
  }
  for (const user of [manager,lead]) {
    await assert.rejects(saveImplementationSettings(user,{...draft,enabled:true,recipientId:consultant.userId}),/liderança/);
    await assert.rejects(saveImplementationSettings(user,{...draft,enabled:true,recipientId:consultant.userId,
      enableLead:{id:consultant.userId,version:now.toISOString()}}),{statusCode:403});
  }
  await assert.rejects(saveImplementationSettings(manager,{...draft,planRevision:"anterior"}),{statusCode:409});
  await assert.rejects(saveImplementationSettings(manager,{...draft,rules:{...draft.rules,slaHours:0}}),/limites/);
});

test("pausa preserva liderança e projetos, reativação ignora eventos anteriores e edição de projeto mantém os tipos",async ()=>{
  const {editSettings,defaultTopics}=await import("../src/domain/Implementation");
  const {topicEnabled,isAlertRecipient}=await import("../src/services/ImplementationAlertService");
  const config=setup();
  const draft={...config,projects:[],teams:[" SIMER ","SIMER"],recipientId:9,enabled:true,
    topics:{...defaultTopics,updated:false,versions:false}};
  const saved=editSettings(config,draft,now);
  assert.deepEqual(saved.projects,config.projects);
  assert.deepEqual(saved.teams,["SIMER"]);
  assert.ok(isAlertRecipient(lead,saved));
  assert.ok(!topicEnabled("AZURE_UPDATED",saved));
  assert.ok(!topicEnabled("SIMER_VERSION",saved));
  assert.ok(topicEnabled("AZURE_COMPLETED",saved));
  assert.ok(topicEnabled("OPERATION_ALERT",saved));
  assert.ok(topicEnabled("SIMER_VERSION",config));
  assert.throws(()=>editSettings(saved,draft),/mudou/);
  assert.throws(()=>editSettings(config,{...draft,recipientId:null}),/liderança/);
  assert.throws(()=>editSettings(config,{...draft,topics:{updated:false,completed:false,versions:false,operation:false}}),/tipo/);
  const paused=editSettings(saved,{...draft,enabled:false,revision:saved.revision},new Date(+now+1000));
  assert.equal(paused.recipientId,9);
  assert.ok(!isAlertRecipient(lead,paused));
  const edited=editPortfolio(paused,paused,true,[7,9],new Date(+now+1500));
  assert.ok(!isAlertRecipient(lead,edited));
  assert.deepEqual(edited.alertTopics,draft.topics);
  const resumed=editSettings(edited,{...draft,revision:edited.revision},new Date(+now+2000));
  assert.equal(resumed.alertsSince,new Date(+now+2000).toISOString());
  assert.equal(editSettings(resumed,{...draft,revision:resumed.revision},new Date(+now+9000)).alertsSince,resumed.alertsSince);
});

test("alertas exigem vínculo e evidência de entrega e não confundem conclusão com bloqueio", async () => {
  const { implementationEvents } = await import("../src/services/ImplementationAlertService");
  const config=setup();
  const since=new Date("2026-12-15T00:00Z");
  const created=new Date("2026-12-10T14:00Z");
  const rows=[{...ticket,createdDate:created,createdAt:created}];
  const old={...evolution,azureCreatedAt:created,azureChangedAt:now,createdAt:now,blockedProcess:true};
  const items=[old,{...old,id:101,azureCreatedAt:now,state:"Em análise",deliveredVersion:"9.9.9"}];
  const tickets=projectTickets(rows as unknown as Parameters<typeof projectTickets>[0],config,[],false,now);
  const tasks=linkProjectTasks(items as unknown as Parameters<typeof linkProjectTasks>[0],tickets,config,false);
  const data={rows,items,view:{config,tickets,tasks}} as unknown as Parameters<typeof implementationEvents>[0];
  const state={id:1,workItemId:100,field:"state",oldValue:"Aberta",newValue:"Concluído",changedAt:now};
  const events=implementationEvents(data,[state,{...state,id:2,field:"blockedProcess",oldValue:"false",newValue:"true"}],9,since,now);
  assert.equal(events.filter(e=>e.kind==="AZURE_COMPLETED").length,1);
  assert.ok(!events.some(e=>e.kind==="SIMER_VERSION" || e.path.endsWith("task=101")));
  assert.doesNotMatch(JSON.stringify(events),/bloqueada|Bloqueio · Sim/);
  const version={...state,field:"deliveredVersion",oldValue:"1.2.3",newValue:"1.2.4",changedAt:new Date(+now-10000)};
  const revisions=implementationEvents(data,[{...version,id:3},{...version,id:2,oldValue:"1.2.4",newValue:"1.2.5",changedAt:now}],9,since,now);
  assert.deepEqual(revisions.filter(e=>e.kind==="SIMER_VERSION").map(e=>e.title),["Implantação · Versão 1.2.5","Implantação · Versão 1.2.4"]);
});

test("nomes ambíguos e datas anteriores à abertura não geram atribuição, atraso ou solução no período",()=>{
  const config=setup();
  config.projects[0]!.consultants.push(8);
  const names=[...users,{id:8,name:"Ana Lima",movideskOwnerName:null}];
  const raw={...ticket,owner:"Ana Lima",ownerHistories:[],actions:[],ownerTeam:"SUPORTE SIMER"};
  const inputs=[raw,{...raw,movideskId:2,status:"Resolvido",baseStatus:"Resolved",resolvedDate:new Date(+now-1000)}];
  const [open,closed]=projectTickets(inputs as unknown as Parameters<typeof projectTickets>[0],config,names,false,now);
  assert.deepEqual(open!.creators,[]);
  assert.deepEqual(open!.participants,[]);
  assert.deepEqual(open!.assigned,[]);
  assert.equal(open!.team,false);
  assert.equal(open!.overdue,false);
  assert.equal(open!.due,null);
  assert.equal(closed!.completed,null);
  assert.equal(closed!.sla,"unmeasured");
});

test("Clientes e Relatórios respeitam o perfil de implantação e a permissão específica de produção",async()=>{
  const {canReadAnalytics}=await import("../src/services/ImplementationAnalytics");
  for (const routine of ["clients","reports"] as const) {
    assert.ok(canReadAnalytics(lead,"implementation",routine));
    assert.ok(!canReadAnalytics(lead,"production",routine));
    assert.ok(!canReadAnalytics(lead,"all",routine));
    assert.ok(canReadAnalytics({...lead,role:"ANALISTA",permissions:[...lead.permissions,"implementation-production"]},"production",routine));
    assert.ok(canReadAnalytics({...lead,role:"ADMIN",permissions:null},"implementation",routine));
    assert.ok(!canReadAnalytics(consultant,"implementation",routine));
    assert.ok(!canReadAnalytics({...lead,permissions:["dashboard"]},"implementation",routine));
  }
});

test("análises reconciliam a virada, o título da Coopermutum, o SLA e o Azure sem expor outro cliente",async t=>{
  mock(t,prisma.systemSetting,"findMany",[]);
  mock(t,prisma.user,"findMany",users);
  const {loadAnalytics,analyticsOptions,analyticsReport,sectorData,clientSnapshot}=await import("../src/services/ImplementationAnalytics");
  const config=setup();
  const camp=resolveSimerClient("CAMP")!;
  config.projects.find(p=>p.client===camp)!.live="2026-12-18";
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(config)});
  const base={...ticket,ticketType:2,subject:"Erro na cobrança",category:"Problema",department:"Financeiro",status:"Resolvido",
    baseStatus:"Resolved",resolvedDate:new Date(+now+2000),dueDate:new Date(+now+1000),taskNumber:100};
  mock(t,prisma.ticket,"findMany",[base,
    {...base,movideskId:2,createdDate:new Date("2026-12-18T03:00:00Z"),subject:"Apenas produção"},
    {...base,movideskId:3,client:"SIAGRI SISTEMAS",subject:"CooperMutum - Financeiro",taskNumber:188},
    {...base,movideskId:4,client:"SIAGRI SISTEMAS",subject:"Outra carteira"},
    {...base,movideskId:5,client:"SIAGRI SISTEMAS",subject:"CooperMutum AGROSYS"},
  ]);
  mock(t,prisma.azureWorkItem,"findMany",[{...evolution,workItemType:"Correção Clientes"},
    {...evolution,id:188,title:"SEGREDO EXTERNO",client:"SIAGRI SISTEMAS",movideskTicket:99,participantMovideskTickets:"3,99"}]);
  mock(t,prisma.movideskSurveyResponse,"findMany",[]);
  const data=await loadAnalytics(lead,"implementation","reports");
  const snapshot=await clientSnapshot(data);
  assert.deepEqual(snapshot.tickets.map(t=>t.client),[camp,COOPERMUTUM]);
  assert.ok(snapshot.clients.includes(resolveSimerClient("COAGRO")!));
  assert.equal(snapshot.tickets[0]!.projectSla,"outside");
  assert.deepEqual(analyticsOptions(data).versions,["1.2.3"]);
  const period={from:new Date("2026-12-01T03:00Z"),to:new Date("2026-12-22T02:59Z")};
  const report=analyticsReport(data,{...period,scope:"clients",filters:{client:COOPERMUTUM}});
  assert.equal(report.records,1);
  assert.equal(report.details[0]!.rows[0]![0],3);
  const versions=analyticsReport(data,{...period,scope:"versions",filters:{client:COOPERMUTUM}});
  assert.equal(versions.records,1);
  assert.equal(versions.details[0]!.rows[0]![8],3);
  assert.doesNotMatch(JSON.stringify([snapshot,report,versions]),/SEGREDO EXTERNO|Outra carteira|Apenas produção|AGROSYS/);
  const sectors=sectorData(data,camp);
  assert.ok(sectors.sectors.length);
  assert.ok(sectors.report({client:camp,sector:sectors.sectors[0]!.key,from:"2026-12-01",to:"2026-12-21"}));
  const prod=await loadAnalytics({...lead,permissions:[...lead.permissions,"implementation-production"]},"production","clients");
  assert.deepEqual(prod.tickets.map(t=>t.movideskId),[2]);
});

test("Clientes mantém múltiplas avaliações, aceita a ausência da tabela de CSAT e propaga outros erros", async t=>{
  const {clientSnapshot}=await import("../src/services/ImplementationAnalytics");
  const source={clients:["CAMP"],tickets:[{movideskId:1,client:"CAMP"}],tasks:[],phase:"implementation"} as unknown as Parameters<typeof clientSnapshot>[0];
  const survey=mock(t,prisma.movideskSurveyResponse,"findMany",[
    {ticketId:1,value:5,responseDate:now},{ticketId:1,value:3,responseDate:new Date(+now-1000)}]);
  const result=await clientSnapshot(source);
  assert.equal(result.tickets[0]!.satisfactionScore,5);
  assert.equal(result.tickets[0]!.surveyResponses.length,2);
  survey.mock.mockImplementation(async()=>{throw Object.assign(new Error("ausente"),{code:"P2021"});});
  const fallback=await clientSnapshot(source);
  assert.equal(fallback.surveysAvailable,false);
  assert.equal(fallback.tickets.length,1);
  survey.mock.mockImplementation(async()=>{throw new Error("falha na consulta");});
  await assert.rejects(clientSnapshot(source),/falha na consulta/);
});

test("autoria reconhece o e-mail do Movidesk, os nomes de origem e a liderança sem confundir ações ou responsáveis",async t=>{
  const config=setup();
  config.projects[0]!.lead=9;
  config.roster=[{name:"Ana Lima",owner:"Ana do Cadastro",email:"ana@example.test",client:"",goLive:false}];
  mock(t,prisma.systemSetting,"findUnique",{value:JSON.stringify(config)});
  mock(t,prisma.systemSetting,"findMany",[]);
  mock(t,prisma.user,"findMany",[
    {id:7,name:"Ana do Hub",movideskOwnerName:"Ana do Movidesk",email:"ana@example.test"},
    {id:9,name:"Líder Teste",movideskOwnerName:null}]);
  const base={...ticket,client:config.projects[0]!.client,ticketType:2,ownerHistories:[],actions:[]};
  const cases=["ANA DE SOUZA LIMA","Ana Lima","Ana do Cadastro","Ana do Movidesk","Lider Teste","Outro"];
  mock(t,prisma.ticket,"findMany",[
    ...cases.map((createdBy,i)=>({...base,id:i+1,movideskId:i+1,createdBy,owner:"Ana do Hub"})),
    {...base,id:7,movideskId:7,client:"SIAGRI SISTEMAS",subject:"Erro em CAMP",createdBy:"Ana de Souza Lima"},
    {...base,id:8,movideskId:8,client:"SIAGRI SISTEMAS",subject:"Projeto indefinido",createdBy:"Ana de Souza Lima"},
  ]);
  mock(t,prisma,"$queryRaw",[1,7,8].map(id=>({id,email:" ANA@EXAMPLE.TEST "})));
  mock(t,prisma.azureWorkItem,"findMany",[]);
  const view=await implementationView(lead);
  assert.deepEqual(view.tickets.map(row=>row.creators),[[7],[7],[7],[7],[9],[],[7]]);
  assert.deepEqual(view.tickets[0]?.participants,[7]);
  assert.deepEqual(view.tickets[4]?.assigned,[7]);
  assert.equal(view.tickets.at(-1)?.client,resolveSimerClient("CAMP"));
  assert.deepEqual(view.pendingSIAGRI,[{id:8,author:7,date:"2026-12-17"}]);
  assert.doesNotMatch(JSON.stringify(view),/example\.test|Projeto indefinido/);
  assert.equal((await implementationView(consultant)).pendingSIAGRI,undefined);
});

test("e-mail diferencia homônimos, sem crédito por e-mail duplicado ou conflito com outro nome inequívoco",async()=>{
  const {authorIndex}=await import("../src/domain/ImplementationAuthors");
  const people=[
    {id:1,name:"Ana Lima",movideskOwnerName:null,email:"ana1@example.test"},
    {id:2,name:"Ana Lima",movideskOwnerName:null,email:"ana2@example.test"},
    {id:3,name:"Outra Pessoa",movideskOwnerName:null,email:null},
  ];
  const index=authorIndex(people);
  assert.equal(index.resolve("Ana Lima",null),null);
  assert.equal(index.resolve("Ana Lima","ana2@example.test"),2);
  assert.equal(index.resolve("Outra Pessoa","ana2@example.test"),null);
  assert.equal(index.resolve("Ana",null),null);
  assert.equal(authorIndex([...people,{...people[1]!,id:4}]).resolve("Ana Lima","ana2@example.test"),null);
});

test("prontidão exige projeto ativo, liderança, itens conhecidos e revisão atual",async()=>{
  const {changePlan,defaults}=await import("../src/services/ImplementationPlan");
  const config=setup();
  const p=config.projects[0]!;
  p.live="";p.pending=false;
  const view={config} as Awaited<ReturnType<typeof implementationView>>;
  const start={revision:"0",rules:defaults,entries:[]};
  const input={kind:"readiness",client:p.client,checked:["approval","approval"],revision:"0",portfolioRevision:config.revision,by:121};
  assert.throws(()=>changePlan(start,consultant,input,view),/liderança/);
  assert.throws(()=>changePlan(start,lead,{...input,checked:["hack"]},view),/Checklist/);
  const next=changePlan(start,lead,input,view,now);
  assert.deepEqual(next.readiness,[{client:p.client,checked:["approval"],by:lead.userId,at:now.toISOString()}]);
  assert.throws(()=>changePlan(next,lead,input,view),/mudou/);
  p.live="2026-12-14";
  assert.throws(()=>changePlan(start,lead,input,view),/indisponível/);
});

test("cobrança valida a data civil, tipo e limites, mantendo o autor autenticado",async()=>{
  const {contactEntry}=await import("../src/services/ImplementationOperations");
  const input={kind:"request",note:" Retorno ",impact:" Atraso ",next:"2026-12-28",by:444};
  assert.deepEqual(contactEntry(input,lead.userId,now),{...input,note:"Retorno",impact:"Atraso",at:now.toISOString(),by:lead.userId});
  for(const patch of [{next:"2026-02-29"},{kind:"auto"},{note:" "},{impact:"x".repeat(401)}]){
    assert.throws(()=>contactEntry({...input,...patch},lead.userId,now));
  }
  assert.equal(contactEntry({...input,kind:"reply",next:null},lead.userId,now).next,null);
});

test("prazos e cobranças são lidos em lote e separados por tarefa, cliente e fase",async t=>{
  const {taskSignals,contactKey,deadlineKey}=await import("../src/services/ImplementationOperations");
  const base={kind:"task" as const,client:"A",phase:"implementation",id:70};
  const due=deadlineKey(base);
  const stored=mock(t,prisma.systemSetting,"findMany",[
    {key:due,value:JSON.stringify({promise:"2026-12-22"})},
    {key:contactKey(base),value:JSON.stringify({entries:[{kind:"request",at:"2026-12-21"},{kind:"reply",at:"2026-12-22"}]})}
  ]);
  mock(t,prisma.auditLog,"findMany",[
    {entityId:due,createdAt:now,userId:7,metadata:{before:{promise:"2026-12-20"},after:{promise:"2026-12-22"}}}
  ]);
  const view={tasks:[base,{...base,phase:"production"}],tickets:[
    {...base,taskLinks:[{id:70,source:"Azure DevOps"}]},
    {...base,client:"B",taskLinks:[{id:70,source:"Movidesk"}]},
  ]};
  const rows=await taskSignals(view,[{id:70,slaLimit:now,azureChangedAt:now}]);
  assert.equal(stored.mock.callCount(),1);
  assert.equal(rows.length,3);
  assert.equal(rows[0]?.history[0]?.before,"2026-12-20");
  assert.equal(rows[0]?.lastRequest,"2026-12-21");
  assert.equal(rows[0]?.lastContact?.kind,"reply");
  assert.equal(rows[2]?.sla,null);
  for(const r of rows.slice(1))assert.deepEqual([r.lastContact,r.promise,r.history],[null,null,[]]);
});

test("a categoria Evolução não gera atraso de solução e preserva o SLA de outros atendimentos",()=>{
  const source={...ticket,createdDate:new Date("2026-12-16T16:20Z")};
  const rows = [{...source,category:"Evolução"}, {...source,category:"Problema",movideskId:900002}];
  const result = projectTickets(rows as Parameters<typeof projectTickets>[0],setup(),users,false,now);
  assert.equal(result[0]?.sla,"excluded");
  assert.equal(result[0]?.due,null);
  assert.equal(result[0]?.overdue,false);
  assert.equal(result[1]?.overdue,true);
});

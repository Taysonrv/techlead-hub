import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { buildClientSectorReport, identifyTicketSector, sectorOptions, type SectorTaskInput, type SectorTicketInput } from "../src/domain/ClientSectorReport";
import { SIMER_CLIENTS } from "../src/domain/OperationalScope";
import { buildClientSectorBrief } from "../src/domain/ClientSectorReportBrief";
import { ClientSectorPdfLayout } from "../src/services/ClientSectorPdfLayout";
import { exportClientSectorExecutivePdf } from "../src/services/ClientSectorExecutivePdf";
import { exportSectorWorkbook } from "../src/services/ClientSectorReportExport";

const client = SIMER_CLIENTS[0];
const scope = { client, sector: "financeiro", from: "2026-09-01", to: "2026-11-30" };
const now = new Date("2026-12-03T12:00:00Z");
const ticket = (id: number, overrides: Partial<SectorTicketInput> = {}): SectorTicketInput => ({
  movideskId: id, subject: "Falha ao transmitir remessa CNAB", client, createdDate: new Date("2026-09-03T12:00:00Z"),
  status: "Em Andamento", baseStatus: "InAttendance", category: "Problema", cause: null, urgency: "Média",
  owner: "ANALISTA INTERNO TESTE", taskNumber: null, businessArea: "Financeiro", department: null,
  service: "ATENDIMENTO AO CLIENTE » SIAGRI SIMER » FINANCEIRO » REMESSA CNAB",
  serviceFirstLevel: null, serviceSecondLevel: null, serviceThirdLevel: null, actions: [], ...overrides,
});
const task = (id: number, overrides: Partial<SectorTaskInput> = {}): SectorTaskInput => ({
  id, title: "TITULO INTERNO DA TAREFA", workItemType: "Correção Clientes", state: "Concluído", client: "BOM JESUS", participantClients: null,
  module: "FINANCEIRO", process: "Remessa CNAB", movideskTicket: null, participantMovideskTickets: null,
  azureClosedAt: new Date("2026-09-01T03:00:00Z"), deliveredVersion: "7.18.38-rc", criticality: null, blockedProcess: false, ...overrides,
});

test("cruza cliente, setor, vínculos e datas oficiais de abertura e entrega em Brasília", () => {
  const tickets = [
    ticket(1, { createdDate: new Date("2026-08-03T14:00:00Z"), urgency: "Crítico" }),
    ticket(2, { subject: "Falha ao transmitir remessa CNAB 123", taskNumber: 101 }),
    ticket(3, { subject: "Falha ao transmitir remessa CNAB 456" }),
    ticket(4, { businessArea: "Compras", service: "SIMER » COMPRAS » PEDIDO DE COMPRA", taskNumber: 104 }),
    ticket(5, { client: SIMER_CLIENTS[1] }),
    ticket(6, { businessArea: null, service: "SIAGRI SIMER" }),
    ticket(7, { businessArea: null, category: "Melhoria", service: "SIAGRI SIMER » FINANCEIRO » REMESSA CNAB" }),
    ticket(8, { category: "Adequação", status: "Cancelado", baseStatus: "Closed" }),
    ticket(9, { taskNumber: 109 }),
    ticket(10, { taskNumber: 106 }),
  ];
  const tasks = [
    task(101, { movideskTicket: 1, participantMovideskTickets: ",2,3," }),
    task(102, { workItemType: "Evolução", azureClosedAt: new Date("2026-11-01T02:45:00Z") }),
    task(103, { azureClosedAt: new Date("2026-09-01T02:59:59Z"), movideskTicket: 1 }),
    task(104, { movideskTicket: 4 }),
    task(105, { deliveredVersion: "Não informado" }),
    task(106, { azureClosedAt: null }),
    task(107, { state: "Cancelado" }),
    task(108, { client: SIMER_CLIENTS[1] }),
    task(109, { client: SIMER_CLIENTS[1], module: "Contratos" }),
    task(110, { client: SIMER_CLIENTS[1], movideskTicket: 5, participantClients: "BOM JESUS", participantMovideskTickets: ",7," }),
  ];
  const options = sectorOptions(client, tickets, tasks);
  assert.deepEqual(options.map(o => o.key), ["compras", "financeiro"]);
  const r = buildClientSectorReport(scope, tickets, tasks, now);
  assert.deepEqual(r.tickets.map(r => r.id), [2, 3, 7, 8, 9, 10]);
  assert.equal(r.summary.earlierOpen, 1);
  assert.equal(r.summary.criticalOpen, 1);
  assert.equal(r.summary.improvement, 1);
  assert.equal(r.summary.adaptation, 1);
  assert.equal(r.summary.unclassifiedArea, 1);
  assert.deepEqual(r.deliveries.map(item => item.id), [102, 101, 110]);
  assert.deepEqual(r.deliveries.find(item => item.id === 101)?.ticketIds, [1, 2, 3]);
  assert.deepEqual(r.monthly.map(m => [m.month, m.total, m.corrections, m.evolutions]), [
    ["2026-09", 6, 2, 0], ["2026-10", 0, 0, 1], ["2026-11", 0, 0, 0],
  ]);
  assert.equal(r.coverage.withoutVersion, 1);
  assert.equal(r.coverage.withoutConclusionDate, 1);
  assert.equal(r.coverage.unverifiedLinks, 1);
  assert.ok(!r.tasks.some(item => item.id === 109));
  assert.ok(r.recurrences[0]?.ticketIds.includes(2));
  assert.ok(r.recurrences[0]?.ticketIds.includes(3));
});

test("o recorte por setor ou serviço aproveita a hierarquia e assuntos de entrada claros sem duplicar chamados", async () => {
  const generic = { businessArea: null, department: null, service: "SIMER" };
  const rows = [
    ticket(601, {
      ...generic, department: "Faturamento - Entrada", service: "ATENDIMENTO AO CLIENTE » SIMER » FATURAMENTO DE ENTRADA",
      subject: "Faturamento de entrada com rejeição de ICMS",
    }),
    ticket(602, {
      ...generic, businessArea: "Fiscal", service: "ATENDIMENTO AO CLIENTE » SIMER » FISCAL » REJEIÇÕES",
      serviceFirstLevel: "ATENDIMENTO AO CLIENTE", serviceSecondLevel: "SIMER", serviceThirdLevel: "FATURAMENTO DE ENTRADA",
    }),
    ticket(603, {
      ...generic, department: "Compras", service: "FATURAMENTO DE ENTRADA",
      subject: "Rejeição ao salvar documento",
    }),
    ticket(604, { ...generic, subject: "Faturamento Entrada por Transferência", taskNumber: 701 }),
    ticket(605, { ...generic, service: "SIMER » FISCAL", subject: "Nota fiscal de entrada com CFOP incorreto" }),
    ticket(606, { ...generic, subject: "Erro no XML da nota fiscal" }),
    ticket(607, { ...generic, subject: "Importação NF-e Terceiro com rejeição" }),
    ticket(608, {
      ...generic, service: "SIMER » FATURAMENTO DE SAÍDA", subject: "Faturamento de saída difere do faturamento de entrada",
    }),
    ticket(609, { ...generic, client: SIMER_CLIENTS[1], subject: "Faturamento de entrada" }),
    ticket(610, { ...generic, createdDate: new Date("2026-08-31T12:00:00Z"), subject: "Nota de entrada sem baixa" }),
    ticket(611, { ...generic, department: "Faturamento de saída", subject: "Faturamento de entrada comparado com saída" }),
  ];
  const tasks = [
    task(701, { module: "Fiscal", process: "Importação NF-e de terceiros", movideskTicket: 604 }),
    task(702, { module: "Faturamento", process: "Entrada de notas fiscais", movideskTicket: null }),
    task(703, { module: "Fiscal", process: "Faturamento Entrada", movideskTicket: 608 }),
    task(704, { client: SIMER_CLIENTS[1], module: "Faturamento de Entrada", movideskTicket: null }),
  ];
  const sectors = sectorOptions(client, rows, tasks);
  assert.equal(sectors.filter(item => item.key === "faturamento de entrada").length, 1);
  assert.ok(sectors.some(item => item.key === "importacao nf-e de terceiros"));
  const report = { ...buildClientSectorReport({ ...scope, sector: "Faturamento de Entrada" }, rows, tasks, now),
    sectorLabel: "Faturamento de entrada" };
  assert.deepEqual(report.tickets.map(item => [item.id, item.sectorSource]), [
    [601, "area"], [602, "service"], [603, "service"], [604, "subject"], [605, "subject"],
  ]);
  assert.equal(report.summary.opened, 5);
  assert.equal(report.summary.earlierOpen, 1);
  assert.equal(report.coverage.sectorBySubject, 2);
  assert.deepEqual(report.deliveries.map(item => [item.id, item.scopeEvidence]), [[701, "ticket"], [702, "process"]]);
  assert.equal(report.monthly[0]?.total, report.summary.opened);
  assert.deepEqual(buildClientSectorReport({ ...scope, sector: "Importação NFe de Terceiros" }, rows, tasks, now)
    .tickets.map(item => item.id), [607]);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await exportSectorWorkbook(report));
  assert.equal(workbook.getWorksheet("Resumo executivo")?.getCell("B4").value, 5);
  assert.match(String(workbook.getWorksheet("Atendimentos")?.getCell("O7").value), /Incluído no recorte pelo assunto/);
  assert.match(exportClientSectorExecutivePdf(report).toString("latin1"), /pelo assunto/);
});

test("infere a rotina financeira pelo assunto quando falta o serviço específico", () => {
  const financial = { service: "ATENDIMENTO AO CLIENTE » SIMER » FINANCEIRO" };
  const bordero = ticket(10, {
    businessArea: null, service: "FINANCEIRO » SIMER » ATENDIMENTO AO CLIENTE",
    subject: "Títulos de borderôs não baixaram após estorno", createdDate: new Date("2026-12-01T14:00:00Z"),
  });
  const r = buildClientSectorReport({ ...scope, to: "2026-12-03" }, [
    bordero,
    ticket(11, { ...financial, subject: "Relatório de contas a pagar e receber", category: "Bug" }),
    ticket(12, { ...financial, subject: "Valor do título liberado, mas sem baixa" }),
    ticket(13, { ...financial, subject: "Alterar o título da aba de consulta" }),
    ticket(14, { subject: "Erro no boleto", category: "Adequação" }),
    ticket(15, { service: "SIMER", businessArea: null, subject: "Contas a pagar" }),
  ], [], now);
  const rows = new Map(r.tickets.map(row => [row.id, [row.routine, row.routineSource, row.kind]]));
  assert.deepEqual([...rows], [
    [10, ["Borderô", "subject", "support"]],
    [11, ["Contas a pagar e receber", "subject", "bug"]],
    [12, ["Títulos financeiros", "subject", "support"]],
    [13, ["Rotina não informada", "unknown", "support"]],
    [14, ["REMESSA CNAB", "service", "adaptation"]],
  ]);
  assert.equal(r.tickets[0]?.classificationReview, null);
  assert.equal(r.coverage.routineBySubject, 3);
  assert.equal(r.coverage.unknownRoutine, 1);
  assert.equal(r.summary.unclassifiedArea, 1);
  assert.equal(r.summary.bug, 1);
  assert.equal(r.monthly[0]?.bug, 1);
  assert.equal(identifyTicketSector(ticket(16, {
    ...financial, subject: "Relatório de análise e aprovação de crédito com limite divergente",
  })).routine, "Análise e aprovação de crédito");
  assert.equal(identifyTicketSector(ticket(17, {
    service: "COMPRAS", businessArea: "Compras", subject: "Contas a pagar",
  })).routineSource, "unknown");
  assert.equal(identifyTicketSector(ticket(18, {
    service: "CONTAS A RECEBER » FINANCEIRO » SIMER » ATENDIMENTO AO CLIENTE", businessArea: null,
  })).routine, "CONTAS A RECEBER");
});

test("reconcilia conclusões e versões por vínculo e mantém a categoria original", () => {
  const done = { taskStatus: "3 - CONCLUÍDO", deliveredVersion: "7.18.42-rc" };
  const tickets = [
    ticket(20, { category: "Bug", taskNumber: 201, ...done }),
    ticket(21, { taskNumber: 202, ...done }),
    ticket(22, { category: "Adequação", taskNumber: 203, ...done }),
    ticket(23, { category: "Problema", taskNumber: 203, ...done }),
    ticket(24, { subject: "Solicitação de melhoria no relatório", taskNumber: 206, ...done }),
    ticket(25, { taskNumber: 206, ...done, deliveredVersion: "7.18.40-rc" }),
    ticket(26, { taskType: "2 - Adequação" }),
    ticket(27, { taskNumber: 209, ...done }),
  ];
  const tasks = [
    task(201, { workItemType: "Evolução", azureClosedAt: null, stateChangedAt: new Date("2026-09-10T14:00:00Z"), deliveredVersion: null }),
    task(202, { workItemType: "Evolução", azureClosedAt: null, deliveredVersion: null }),
    task(203, { client: SIMER_CLIENTS[1], workItemType: "Evolução" }),
    task(204, { workItemType: "Evolução", module: null, process: "Contas a pagar", deliveredVersion: null }),
    task(205, { workItemType: "Evolução", module: null, process: "Título da aba" }),
    task(206, { deliveredVersion: null }),
    task(207, { workItemType: "Evolução", state: "Cancelado" }),
    task(208, { workItemType: "Evolução", module: "Compras", process: "Contas a pagar" }),
    task(209, { deliveredVersion: "7.18.45-rc" }),
  ];
  const r = buildClientSectorReport(scope, tickets, tasks, now);
  assert.deepEqual(r.deliveries.map(item => item.id), [201, 209]);
  assert.equal(r.summary.evolutions, 1);
  assert.equal(r.summary.evolutionsConcluded, 2);
  assert.equal(r.summary.bug, 1);
  assert.equal(r.summary.adaptation, 2);
  assert.equal(r.summary.improvement, 0);
  const shipped = r.deliveries[0]!;
  assert.deepEqual([shipped.id, shipped.versions, shipped.versionSource, shipped.conclusionSource],
    [201, ["7.18.42-rc"], "movidesk", "state"]);
  assert.deepEqual(r.deliveries[1]?.versions, ["7.18.45-rc"]);
  assert.equal(r.tasks.find(row => row.id === 204)?.scopeEvidence, "process");
  assert.equal(r.tickets[0]?.classificationReview?.label, "Conferir demanda evolutiva");
  assert.equal(r.tickets[4]?.classificationReview?.label, "Revisar como possível bug");
  assert.match(r.tickets[6]?.classificationEvidence ?? "", /Tipo Task “Adequação”/);
  assert.deepEqual(r.taskClaims.map(row => row.ticketId), [22, 23]);
  assert.equal(r.coverage.movideskCompletedWithoutConfirmation, 1);
  assert.equal(r.coverage.withoutConclusionDate, 1);
  assert.equal(r.coverage.conflictingVersion, 2);
  assert.deepEqual(r.concludedInPeriod.map(row => row.id), [201, 204, 206, 209]);
});

test("apura adequações e melhorias por evidência e distingue chamados de tarefas concluídas", async () => {
  const tickets = [
    ticket(301, { category: "Problema", taskNumber: 401 }),
    ticket(302, { category: "Dúvida", taskNumber: 402 }),
    ticket(303, { category: "Solicitação de serviço", taskType: "4 - Adequação" }),
    ticket(304, { category: "Bug", taskNumber: 401 }),
    ticket(305, { category: "Problema", taskNumber: 403 }),
    ticket(306, { category: "Adequação", taskNumber: 404 }),
    ticket(307, { category: "Problema", taskNumber: 405 }),
    ticket(308, { category: "Problema", subject: "Solicitação de adequação do relatório" }),
    ticket(309, { category: "Problema", taskNumber: 406, taskType: "4 - Adequação" }),
    ticket(310, { category: "Problema", taskNumber: 410 }),
    ticket(311, { category: "Problema", taskNumber: 411 }),
  ];
  const evolution = (id: number, overrides: Partial<SectorTaskInput> = {}) =>
    task(id, { workItemType: "Evolução", ...overrides });
  const tasks = [
    evolution(401, { tags: "Produto; Adequação fiscal" }),
    evolution(402, { title: "[Financeiro] Adequação da remessa", deliveredVersion: null }),
    evolution(403, { title: "Falha após adequação do relatório" }),
    evolution(404),
    evolution(405, { tags: "Melhoria", title: "Adequação da consulta" }),
    task(406),
    evolution(407, { client: "OUTRO CLIENTE", participantClients: "CAMP | BOM JESUS", title: "[Adequação] Ajustar leiaute" }),
    evolution(408, { module: "Compras", tags: "Adequação" }),
    evolution(409, { client: "OUTRO CLIENTE", tags: "Adequação" }),
    evolution(410, { tags: "Melhoria" }),
    evolution(411, { tags: "Adequação", state: "Cancelado" }),
    evolution(412, { movideskTicket: 309, state: "Em andamento" }),
  ];
  const report = { ...buildClientSectorReport(scope, tickets, tasks, now), sectorLabel: "Financeiro" };
  const ticketById = new Map(report.tickets.map(item => [item.id, item]));
  const taskById = new Map(report.tasks.map(item => [item.id, item]));

  assert.deepEqual(report.tickets.filter(row => row.kind === "adaptation").map(row => row.id), [301, 302, 303, 306]);
  assert.equal(report.summary.adaptation, 4);
  assert.equal(report.summary.improvement, 1);
  assert.equal(report.monthly[0]?.adaptation, 4);
  assert.equal(report.summary.bug, 1);
  assert.equal(ticketById.get(301)?.category, "Problema");
  assert.match(ticketById.get(301)?.classificationEvidence ?? "", /Etiqueta .*#401/);
  assert.match(ticketById.get(302)?.classificationEvidence ?? "", /título .*#402/);
  assert.match(ticketById.get(303)?.classificationEvidence ?? "", /Tipo Task/);
  assert.equal(ticketById.get(305)?.kind, "support");
  assert.equal(ticketById.get(307)?.kind, "support");
  assert.equal(ticketById.get(308)?.kind, "support");
  assert.match(ticketById.get(308)?.classificationReview?.label ?? "", /possível adequação/);
  assert.equal(ticketById.get(309)?.kind, "support");
  assert.equal(ticketById.get(311)?.kind, "support");
  assert.deepEqual(report.categories.find(category => category.label === "Adequação")?.ticketIds, [306]);
  assert.equal(taskById.get(403)?.nature, null);
  assert.match(taskById.get(404)?.nature?.evidence ?? "", /Categoria .*#306/);
  assert.equal(taskById.get(405)?.nature, null);
  assert.equal(taskById.get(407)?.scopeEvidence, "module");
  assert.equal(taskById.get(412)?.nature, null);
  for (const id of [408, 409]) assert.equal(taskById.has(id), false);
  assert(!report.deliveries.some(task => task.id === 402 || task.id === 411));

  assert.equal(report.summary.evolutionsConcluded, 7);
  assert.equal(report.summary.evolutions, 6);
  assert.equal(report.summary.adjustments, 8);
  const internal = exportClientSectorExecutivePdf(report).toString("latin1");
  assert.match(internal, /Ajustes no período/);
  assert.doesNotMatch(internal, /Natureza da evolução|Adequações 4|Melhorias 1/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await exportSectorWorkbook(report));
  const worksheet = workbook.getWorksheet("Atendimentos")!;
  assert.equal(worksheet.getCell("F4").value, "Ajuste");
  assert.equal(worksheet.getCell("G4").value, "Problema");
  assert.match(String(worksheet.getCell("O4").value), /#401/);
  const development = workbook.getWorksheet("Desenvolvimento")!;
  const adjustmentRows = development.getRows(4, development.rowCount - 3)!.filter(row => row.getCell("E").value);
  assert.equal(adjustmentRows.length, 8);
  assert(adjustmentRows.every(row => row.getCell("C").value === "Ajuste"));
});

test("consolida ajustes por tarefa confirmada e usa o mês de conclusão ou da primeira abertura", () => {
  const tickets = [
    ticket(701, { category: "Adequação", taskNumber: 810 }),
    ticket(702, { category: "Melhoria", taskNumber: 810, createdDate: new Date("2026-10-02T12:00:00Z") }),
    ticket(703, { category: "Melhoria", taskNumber: 811, createdDate: new Date("2026-10-03T12:00:00Z") }),
    ticket(704, { category: "Adequação", taskNumber: 811 }),
    ticket(705, { category: "Adequação", createdDate: new Date("2026-10-05T12:00:00Z") }),
    ticket(706, { category: "Bug", taskNumber: 814 }),
    ticket(707, { category: "Ajuste", taskNumber: 815, createdDate: new Date("2026-10-06T12:00:00Z") }),
  ];
  const tasks = [
    task(810, { workItemType: "Evolução", azureClosedAt: new Date("2026-11-05T12:00:00Z") }),
    task(811, { workItemType: "Evolução", state: "Em andamento", azureClosedAt: null }),
    task(813, { workItemType: "Evolução", azureClosedAt: new Date("2026-10-14T12:00:00Z"), deliveredVersion: null }),
    task(814),
    task(815, { workItemType: "Evolução", azureClosedAt: new Date("2026-08-14T12:00:00Z") }),
  ];
  const report = buildClientSectorReport(scope, tickets, tasks, now);
  assert.equal(report.summary.adjustments, 5);
  assert.equal(report.summary.evolutionsConcluded, 2);
  assert.deepEqual(report.monthly.map(row => [row.month, row.adjustments]), [
    ["2026-09", 1], ["2026-10", 3], ["2026-11", 1],
  ]);
  assert.deepEqual(report.adjustments.find(item => item.taskId === 810), {
    taskId: 810, ticketIds: [701, 702], month: "2026-11", concluded: true,
  });
  assert.deepEqual(report.adjustments.find(item => item.taskId === 811), {
    taskId: 811, ticketIds: [703, 704], month: "2026-09", concluded: false,
  });
  assert.deepEqual(report.adjustments.find(item => item.taskId === null)?.ticketIds, [705]);
  assert.equal(report.adjustments.find(item => item.taskId === 815)?.concluded, false);
  assert.equal(report.summary.corrections, 1);
});

test("sinaliza relatos e coincidências temporais, excluindo outra rotina, melhoria solicitada e entrega posterior", () => {
  const tickets = [
    ticket(1, { subject: "Erro ao enviar remessa após a versão 7.18.38-rc" }),
    ticket(2, { subject: "Falha ao transmitir remessa CNAB" }),
    ticket(3, { service: "SIAGRI SIMER » FINANCEIRO » BAIXA DE CONTRATOS" }),
    ticket(4, { subject: "Erro após mudança", causeDetail: "Ocorreu erro depois da nova versão 7.18.99-rc", taskNumber: 102 }),
    ticket(5, { subject: "Solicitar uma opção após a atualização", category: "Melhoria" }),
    ticket(6, { subject: "Falha após a entrega da melhoria", service: "SIAGRI SIMER » FINANCEIRO » PAGAMENTO DE GUIAS" }),
  ];
  const tasks = [
    task(101),
    task(102, { movideskTicket: 4, deliveredVersion: "7.18.99-rc", process: "Contrato", azureClosedAt: new Date("2026-09-04T12:00:00Z") }),
    task(103, { workItemType: "Evolução", process: "Pagamento de guias" }),
  ];
  const byId = new Map(buildClientSectorReport(scope, tickets, tasks, now).releaseCases.map(row => [row.ticketId, row]));
  assert.deepEqual([...byId.keys()].sort(), [1, 2, 4, 6]);
  assert.equal(byId.get(1)?.evidence, "reported");
  assert.deepEqual(byId.get(1)?.taskIds, [101]);
  assert.equal(byId.get(2)?.evidence, "temporal");
  assert.deepEqual(byId.get(4)?.taskIds, []);
  assert.deepEqual(byId.get(4)?.versions, ["7.18.99-rc"]);
  assert.deepEqual(byId.get(6)?.taskIds, [103]);
});

test("exporta seis páginas para diretoria e coordenação e detalha a análise no Excel", async () => {
  const tickets = Array.from({ length: 17 }, (_, index) => ticket(840000 + index, {
    subject: "TEXTO INTERNO SENSIVEL DO ATENDIMENTO", taskNumber: 101,
  }));
  const r = { ...buildClientSectorReport(scope, tickets, [task(101)], now), sectorLabel: "Financeiro" };
  const internal = exportClientSectorExecutivePdf(r).toString("latin1");
  assert.match(internal, /^%PDF/);
  assert.equal(internal.match(/\/Type \/Page\b/g)?.length, 6);
  assert.match(internal, /Resumo executivo/);
  assert.match(internal, /Prioridades da coordenação/);
  assert.match(internal, /Entregas e conferência/);
  assert.match(internal, /Conferência dos dados/);
  assert.match(internal, /Excel interno detalhado/);
  assert.doesNotMatch(internal, /Anexo \| Atendimentos/);
  assert.match(internal, /Histórico mensal de chamados e entregas/);
  assert.match(internal, /Indicadores para a próxima revisão/);
  assert.match(internal, /#840000/);
  assert.doesNotMatch(internal, /#840016/);
  assert.match(internal, /TITULO INTERNO DA TAREFA/);
  assert.match(internal, /Diretoria e Coordenação/);

  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await exportSectorWorkbook(r));
  assert.deepEqual(book.worksheets.map(sheet => sheet.name),
    ["Resumo executivo", "Histórico mensal", "Atendimentos", "Desenvolvimento", "Rotinas", "Plano de trabalho"]);
  assert.equal(book.getWorksheet("Atendimentos")?.rowCount, 20);
  const monthly = book.getWorksheet("Histórico mensal")!;
  assert.equal(monthly.getCell("A4").value, "2026-09");
  assert.deepEqual(monthly.getRow(3).values, [, "Mês", "Aberturas", "Suporte", "Bugs", "Outros", "Correções entregues", "Ajustes"]);
  assert.equal(book.getWorksheet("Desenvolvimento")?.getCell("G4").value, "7.18.38-rc");
  assert.equal(book.getWorksheet("Plano de trabalho")?.getCell("F3").value, "Evidência de aceite");
  assert.equal(book.getWorksheet("Plano de trabalho")?.getCell("I4").value, null);
  const routines = book.getWorksheet("Rotinas")!;
  assert.equal(routines.getCell("B4").alignment.horizontal, "left");
  assert.ok(routines.getRow(4).height! < 20);
  assert.equal(routines.getCell("D4").value, 1);
  assert.equal(routines.getCell("D4").numFmt, "0.0%");
  assert.equal(book.getWorksheet("Atendimentos")?.getCell("G4").value, "Problema");
  assert.equal(book.getWorksheet("Desenvolvimento")?.getCell("I4").value, tickets.map(ticket => ticket.movideskId).join(", "));
});

test("compara meses completos e calcula idade das pendências no dia de Brasília", () => {
  const current = new Date("2026-12-01T02:59:00Z");
  const report = buildClientSectorReport(
    { ...scope, from: "2026-08-02", to: "2027-01-01" },
    [
      ticket(401, { createdDate: new Date("2026-08-01T02:00:00Z"), urgency: "P1" }),
      ticket(402, { createdDate: new Date("2026-09-15T12:00:00Z") }),
      ticket(403, { createdDate: new Date("2026-11-29T22:30:00Z") }),
      ticket(404, { createdDate: new Date("2026-11-30T04:00:00Z") }),
      ticket(405, { createdDate: new Date("2026-11-30T04:00:00Z"), taskNumber: 101 }),
    ],
    [task(101, { state: "Em Andamento", blockedProcess: true })],
    current,
  );
  const brief = buildClientSectorBrief(report);
  assert.equal(report.observedThrough, "2026-11-30");
  assert.deepEqual(report.monthly.map(row => row.month), ["2026-08", "2026-09", "2026-10", "2026-11"]);
  assert.deepEqual([brief.comparison?.previous.month, brief.comparison?.latest.month], ["2026-09", "2026-10"]);
  assert.equal(brief.comparison?.variation, -100);
  assert.equal(brief.pending.find(row => row.id === 403)?.age, 1);
  assert.equal(brief.pending.find(row => row.id === 404)?.age, 0);
  assert.deepEqual(brief.ageBands.map(band => band.tickets.length), [3, 0, 0, 2]);
  assert.deepEqual(brief.activeTasks.map(row => row.id), [101]);
  assert.equal(brief.actions[0]?.key, "critical");
  assert.match(brief.actions[0]?.evidence ?? "", /Impacto/);

  const nextMonth = buildClientSectorReport(report.scope, [
    ticket(403, { createdDate: new Date("2026-11-29T22:30:00Z") }),
  ], [], new Date("2026-12-01T10:00:00Z"));
  const zeroBase = buildClientSectorBrief(nextMonth);
  assert.equal(zeroBase.comparison?.previous.total, 0);
  assert.equal(zeroBase.comparison?.variation, null);
  assert.doesNotMatch(zeroBase.trend, /Infinity|NaN|%/);
});

test("preserva a última evidência de um texto que ocupa mais de uma página do PDF", () => {
  const pdf = new ClientSectorPdfLayout({
    client: "Cliente teste", sector: "Financeiro", audience: "Diretoria e Coordenação",
    period: "01/09/2026 a 30/11/2026", position: "Posição em 03/12/2026",
  });
  const detailed = `Início ${"Informações para revisão da rotina de pagamentos e conciliação. ".repeat(160)} ÚLTIMA EVIDÊNCIA`;
  pdf.table("Anexo de teste", "Anexo paginado", ["ID", "Histórico"], [110, 660], [[555, detailed], [556, "PRÓXIMO REGISTRO"]]);
  const output = pdf.finish().toString("latin1");
  assert.match(output, /Parte 3 de/);
  assert.match(output, /ÚLTIMA EVIDÊNCIA/);
  assert.match(output, /PRÓXIMO REGISTRO/);
  assert.ok(output.indexOf("ÚLTIMA EVIDÊNCIA") < output.indexOf("PRÓXIMO REGISTRO"));
});

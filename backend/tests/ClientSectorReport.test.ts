import assert from "node:assert/strict";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { buildClientSectorReport, sectorOptions, type SectorTaskInput, type SectorTicketInput } from "../src/domain/ClientSectorReport";
import { SIMER_CLIENTS } from "../src/domain/OperationalScope";
import { buildClientSectorBrief } from "../src/domain/ClientSectorReportBrief";
import { ClientSectorPdfLayout } from "../src/services/ClientSectorPdfLayout";
import { exportSectorPdf, exportSectorWorkbook } from "../src/services/ClientSectorReportExport";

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
    ticket(4, { businessArea: "Compras", taskNumber: 104 }),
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
  assert.deepEqual(r.coverage, { withoutVersion: 1, withoutConclusionDate: 1, unverifiedLinks: 1 });
  assert.ok(!r.tasks.some(item => item.id === 109));
  assert.ok(r.recurrences[0]?.ticketIds.includes(2));
  assert.ok(r.recurrences[0]?.ticketIds.includes(3));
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

test("apresenta a base completa no Excel e omite assuntos brutos e detalhes internos no PDF para o cliente", async () => {
  const tickets = Array.from({ length: 17 }, (_, index) => ticket(840000 + index, {
    subject: "TEXTO INTERNO SENSIVEL DO ATENDIMENTO", taskNumber: 101,
  }));
  const r = { ...buildClientSectorReport(scope, tickets, [task(101)], now), sectorLabel: "Financeiro" };
  const internal = exportSectorPdf(r, false).toString("latin1");
  const customer = exportSectorPdf(r, true).toString("latin1");
  assert.match(internal, /^%PDF/);
  assert.match(internal, /TEXTO INTERNO SENSIVEL/);
  assert.match(internal, /TITULO INTERNO DA TAREFA/);
  assert.doesNotMatch(customer, /INTERNO SENSIVEL|ANALISTA INTERNO TESTE|TITULO INTERNO DA TAREFA/);
  assert.match(customer, /840016/);
  assert.match(internal, /Diretoria e Coordenação/);
  assert.match(customer, /Apresentação ao cliente/);
  assert.match(customer, /Plano de trabalho conjunto/);
  assert.match(customer, /Indicadores de acompanhamento/);
  for (const row of tickets) {
    assert.ok(internal.includes(`#${row.movideskId}`));
    assert.ok(customer.includes(`#${row.movideskId}`));
  }
  assert.match(internal, /Cobertura das informações/);

  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await exportSectorWorkbook(r));
  assert.equal(book.getWorksheet("Atendimentos do período")?.rowCount, 20);
  assert.equal(book.getWorksheet("Evolução mensal")?.getCell("A4").value, "2026-09");
  assert.equal(book.getWorksheet("Versões entregues")?.getCell("A4").value, "7.18.38-rc");
  assert.equal(book.getWorksheet("Plano de trabalho")?.getCell("F3").value, "Evidência de aceite");
  assert.equal(book.getWorksheet("Plano de trabalho")?.getCell("I4").value, null);
  assert.equal(book.getWorksheet("Acompanhamento")?.getCell("A4").value, "Aberturas no último mês completo");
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

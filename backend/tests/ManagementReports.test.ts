import { strict as assert } from "node:assert";
import { test } from "node:test";
import ExcelJS from "exceljs";
import { buildManagementReport, managementReportTitles, type ManagementTask, type ManagementTicket, type ReportScope } from "../src/domain/ManagementReport";
import { deliveryVersions } from "../src/domain/AzureDeliveryVersion";
import { exportManagementWorkbook } from "../src/services/ExecutiveReportService";
import { exportManagementPdf } from "../src/services/ManagementPdfService";

const date = (value: string) => new Date(value);
const reference = date("2026-02-01T02:30:00Z");
const from = date("2026-01-01T03:00:00Z");
const to = date("2026-03-01T02:59:59.999Z");
const tickets: ManagementTicket[] = [
  {
    movideskId: 123, subject: "Assunto interno de atendimento", client: "Cliente de teste", owner: "Pessoa de teste",
    category: "Problema", status: "Resolvido", baseStatus: "Resolved", cause: "Erro operacional", businessArea: "Financeiro", department: null,
    serviceThirdLevel: null, serviceSecondLevel: null, taskNumber: 101, createdDate: reference,
    resolvedDate: reference, closedDate: null, dueDate: null, solutionSlaIndicator: "No prazo",
  },
  {
    movideskId: 124, subject: "Dúvida de uso", client: "Cliente de teste", owner: "Pessoa de teste",
    category: "Dúvida", status: "Aberto", baseStatus: "New", cause: null, businessArea: "Comercial", department: null,
    serviceThirdLevel: null, serviceSecondLevel: null, taskNumber: null, createdDate: reference,
    resolvedDate: null, closedDate: null, dueDate: null, solutionSlaIndicator: null,
  },
];
const tasks: ManagementTask[] = [
  {
    id: 101, title: "Correção de teste", client: "Cliente de teste", workItemType: "Correção Clientes", state: "Closed",
    movideskTicket: 123, prioritized: true, blockedProcess: false, azureClosedAt: reference, createdAt: reference,
    versions: deliveryVersions("7.18.42-RC, 7.18.41-rc; 7.18.42-rc"),
  },
];

test("os oito relatórios geram Excel e os dois PDFs a partir dos mesmos indicadores", async () => {
  for (const scope of Object.keys(managementReportTitles) as ReportScope[]) {
    const report = buildManagementReport({ scope, from, to, filters: {} }, tickets, tasks);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await exportManagementWorkbook(report));
    assert.equal(workbook.getWorksheet("Resumo Executivo")?.getCell("B4").value, report.metrics[0]?.value, scope);
    assert.equal(new Set(workbook.worksheets.map(sheet => sheet.name)).size, workbook.worksheets.length, scope);
    assert.ok(exportManagementPdf(report, false).subarray(0, 5).equals(Buffer.from("%PDF-")), scope);
    const publicPdf = exportManagementPdf(report, true).toString("latin1");
    assert.ok(publicPdf.startsWith("%PDF-"), scope);
    assert.doesNotMatch(publicPdf, /Assunto interno de atendimento|Pessoa de teste|Cliente de teste/, scope);
  }
});

test("causas e erros usam o subconjunto de Problemas e agrupam aberturas no horário de Brasília", () => {
  const filters = {};
  const causes = buildManagementReport({ scope: "operational-causes", from, to, filters }, tickets, []);
  assert.equal(causes.records, 1);
  assert.deepEqual(causes.timeline.months.map(row => [row.month, row.values[0]]), [["2026-01", 1], ["2026-02", 0]]);
  assert.deepEqual(causes.details[0]?.rows.map(row => row[0]), [123]);
  const errors = buildManagementReport({ scope: "operational-errors", from, to, filters }, tickets, []);
  assert.deepEqual(errors.tables[0]?.rows, [["Financeiro", 1, 1]]);
});

test("versões compostas são exibidas separadamente e os itens não são duplicados no total", () => {
  const report = buildManagementReport({ scope: "versions", from, to, filters: {} }, [], tasks);
  assert.equal(report.records, 1);
  assert.equal(report.details[0]?.rows.length, 1);
  assert.deepEqual(report.tables.find(table => table.sheet === "Versões")?.rows, [["7.18.41-rc", 1], ["7.18.42-rc", 1]]);
});

test("relatórios gerenciais agrupam rótulos de ajuste nas categorias e nas tarefas", () => {
  const adjustmentTickets = ["Melhoria", "Solicitação de adequação", "Evolução"].map((category, index) => ({
    ...tickets[0]!, movideskId: 130 + index, category,
  }));
  const executive = buildManagementReport({ scope: "executive", from, to, filters: {} }, adjustmentTickets, []);
  assert.deepEqual(executive.tables.find(table => table.sheet === "Categorias")?.rows, [["Ajuste", 3, 1]]);
  assert(executive.details[0]?.rows.every(row => row[6] === "Ajuste"));
  const versions = buildManagementReport({ scope: "versions", from, to, filters: {} }, [], [
    { ...tasks[0]!, workItemType: "Evolução" },
  ]);
  assert.deepEqual(versions.tables.find(table => table.sheet === "Tipos de tarefa")?.rows, [["Ajuste", 1, 1]]);
});

test("a situação atual prevalece para chamados reabertos e cancelados", () => {
  const reopened = { ...tickets[0]!, status: "Reaberto", baseStatus: "InAttendance", closedDate: reference };
  const cancelled = { ...tickets[1]!, status: "Cancelado", baseStatus: "Closed" };
  const report = buildManagementReport({ scope: "executive", from, to, filters: {} }, [reopened, cancelled], tasks);
  assert.equal(report.metrics.find(metric => metric.label === "Pendências atuais")?.value, 1);
  assert.deepEqual(report.timeline.months[0]?.values, [1, 0, 0, 1]);
  assert.deepEqual(report.tables.find(table => table.sheet === "Correções")?.rows[2], ["Priorizadas", 1]);
});

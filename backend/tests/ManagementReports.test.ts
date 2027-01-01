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

test("os oito relatórios geram Excel consolidado e PDF de diretoria a partir dos mesmos indicadores", async () => {
  for (const scope of Object.keys(managementReportTitles) as ReportScope[]) {
    const report = buildManagementReport({ scope, from, to, filters: {} }, tickets, tasks);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await exportManagementWorkbook(report));
    assert.equal(workbook.getWorksheet("Resumo Executivo")?.getCell("B4").value, report.metrics[0]?.value, scope);
    assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ["Resumo Executivo", "Histórico mensal", "Análise",
      ...report.details.filter(table => table.rows.length).map(table => table.sheet),
      ...(report.insights.length ? ["Encaminhamentos"] : [])], scope);
    const analysis = workbook.getWorksheet("Análise")!;
    const rows = analysis.getRows(1, analysis.rowCount)!;
    for (const table of report.tables.filter(table => table.rows.length)) {
      const title = rows.find(row => row.getCell(1).value === table.title);
      assert.ok(title, table.title);
      assert.equal(analysis.getRow(title.number + 1).getCell(1).value, table.columns[0]);
      if (table.percentColumn !== undefined) {
        const percent = analysis.getRow(title.number + 2).getCell(table.percentColumn + 1);
        assert.equal(percent.value, table.rows[0]?.[table.percentColumn]);
        assert.equal(percent.numFmt, "0.0%");
      }
    }
    for (const table of report.details.filter(table => table.rows.length)) {
      assert.equal(workbook.getWorksheet(table.sheet)?.rowCount, table.rows.length + 3);
    }
    const pdf = exportManagementPdf(report).toString("latin1");
    assert.match(pdf, /^%PDF-/, scope);
    assert.match(pdf, /Diretoria e Coordenação/, scope);
  }
});

test("o Excel omite abas de análise e detalhe sem registros", async () => {
  const report = buildManagementReport({ scope: "versions", from, to, filters: {} }, [], []);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await exportManagementWorkbook(report));
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ["Resumo Executivo", "Histórico mensal"]);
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
  const adjustmentTickets = ["Melhorias", "4 - Solicitação de adequação", "Evolução"].map((category, index) => ({
    ...tickets[0]!, movideskId: 130 + index, category,
  }));
  for (const scope of ["executive", "analysts", "sla", "clients"] as const) {
    const report = buildManagementReport({ scope, from, to, filters: {} }, adjustmentTickets, []);
    assert.deepEqual(report.tables.find(table => table.sheet === "Categorias")?.rows, [["Ajuste", 3, 1]], scope);
    assert(report.details[0]?.rows.every(row => row[6] === "Ajuste"), scope);
    const monthly = report.tables.find(table => table.sheet === "Evolução Categorias");
    assert.deepEqual(monthly?.rows.map(row => row.slice(1)), [["Ajuste", 3]], scope);
  }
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

test("resoluções do período incluem clientes e analistas sem entradas, inclusive na exportação", async () => {
  const previous = { ...tickets[0]!, movideskId: 125, createdDate: date("2025-12-17T10:00:00Z"),
    owner: "Outro responsável", client: "Outro cliente", supportSla: "within" as const };
  const result = buildManagementReport({ scope: "executive", from, to, filters: {} }, tickets, tasks, reference, [tickets[0]!, previous]);
  for (const sheet of ["Analistas", "Clientes"]) {
    const table = result.tables.find(t => t.sheet === sheet)!;
    assert.equal(table.columns.at(-1), "Resoluções no período");
    assert.deepEqual(table.rows.map(row => [row[1], row.at(-1)]), [[2, 1], [0, 1]]);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await exportManagementWorkbook(result));
  assert.ok(workbook.getWorksheet("Análise")!.getSheetValues().flat().includes("Resoluções no período"));
});

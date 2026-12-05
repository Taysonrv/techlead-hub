import ExcelJS from "exceljs";
import { reportDayLabel, reportFiltersLabel, reportMonthLabel, type ManagementReport } from "../domain/ManagementReport";
import { addReportAnalysisSheet, addReportSheet } from "./ReportWorkbookLayout";

export async function exportManagementWorkbook(report: ManagementReport) {
  const book = new ExcelJS.Workbook();
  book.creator = "TechLead Hub";
  book.title = report.title;
  book.created = new Date(report.generatedAt);
  const context = report.title + " | " + reportDayLabel(report.from) + " a " + reportDayLabel(report.to);
  addReportSheet(book, { name: "Resumo Executivo", context, headings: ["Indicador", "Resultado", "Como ler"], widths: [39, 20, 80],
    rows: [...report.metrics.map(metric => [metric.label, metric.value, metric.detail ?? null]),
      ["Filtros aplicados", null, reportFiltersLabel(report.filters)], ["Data de referência", null, report.basis],
      ["Posição dos dados", null, new Date(report.generatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })]] });
  addReportSheet(book, { name: "Histórico mensal", context, headings: ["Mês", ...report.timeline.series],
    rows: report.timeline.months.map(month => [reportMonthLabel(month.month), ...month.values]) });
  addReportAnalysisSheet(book, context, report.tables);
  for (const table of report.details.filter(table => table.rows.length)) {
    addReportSheet(book, { name: table.sheet, context, headings: table.columns, rows: table.rows, percentColumn: table.percentColumn });
  }
  if (report.insights.length) addReportSheet(book, { name: "Encaminhamentos", context, headings: ["Prioridade", "Tema", "Achado", "Ação proposta"],
    widths: [17, 33, 65, 65], rows: report.insights.map(insight => [insight.priority, insight.topic, insight.finding, insight.recommendation]) });
  return Buffer.from(await book.xlsx.writeBuffer());
}

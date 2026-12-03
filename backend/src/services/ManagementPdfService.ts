import {
  reportDayLabel, reportFiltersLabel, reportMonthLabel, type ManagementReport, type ReportCell, type ReportTable,
} from "../domain/ManagementReport";
import { ClientSectorPdfLayout } from "./ClientSectorPdfLayout";

function tableRows(table: ReportTable, clientCopy: boolean, limit?: number): ReportCell[][] {
  const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
  return table.rows.slice(0, limit).map((row, index) => row.map((value, column) => {
    if (clientCopy && column === 0 && table.sensitive) return (table.sensitive === "analyst" ? "Responsável " : "Cliente ") + (index + 1);
    return column === table.percentColumn && typeof value === "number" ? percent.format(value) : value;
  }));
}

function widthsFor(table: ReportTable) {
  const weights = table.columns.map((heading, index) =>
    Math.min(44, Math.max(8, heading.length + 2, ...table.rows.slice(0, 20).map(row => String(row[index] ?? "").length))));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map(value => value * 770 / total);
}

export function exportManagementPdf(report: ManagementReport, clientCopy: boolean) {
  const filtered = clientCopy ? { ...report.filters, analyst: undefined } : report.filters;
  const pdf = new ClientSectorPdfLayout({
    title: report.title,
    client: report.filters.client ?? "Carteira SIMER",
    sector: "",
    audience: clientCopy ? "Apresentação ao cliente" : "Diretoria e Coordenação",
    period: "Período de " + reportDayLabel(report.from) + " a " + reportDayLabel(report.to),
    position: reportFiltersLabel(filtered),
  });
  const count = new Intl.NumberFormat("pt-BR");
  pdf.overview(
    report.metrics.map(metric => ({ ...metric, value: typeof metric.value === "number" ? count.format(metric.value) : metric.value })),
    [
      { label: "Data de referência", value: report.basis },
      ...report.metrics.filter(metric => metric.detail).map(metric => ({ label: metric.label, value: metric.detail! })),
      ...report.insights.slice(0, 2).map(insight => ({ label: insight.topic, value: insight.finding })),
    ],
  );
  pdf.trend(report.timeline.title, report.timeline.series,
    report.timeline.months.map(month => ({ label: reportMonthLabel(month.month), values: month.values })), report.basis);
  for (const table of report.tables) {
    const rows = tableRows(table, clientCopy, 15);
    const hint = table.rows.length > rows.length ? "Primeiras " + rows.length + " de " + table.rows.length + " linhas." : "";
    pdf.table(table.title, hint, table.columns, widthsFor(table), rows, true);
  }
  if (report.insights.length) {
    pdf.table("Encaminhamentos", "", ["Tema", "Achado", "Ação proposta"], [150, 255, 365],
      report.insights.map(insight => [insight.topic, insight.finding, insight.recommendation]), true);
  }
  pdf.table("Histórico mensal", "", ["Mês", ...report.timeline.series],
    [120, ...report.timeline.series.map(() => 650 / report.timeline.series.length)],
    report.timeline.months.map(month => [reportMonthLabel(month.month), ...month.values]), true);
  if (!clientCopy) {
    for (const table of report.details) {
      const rows = tableRows(table, false, 15);
      pdf.table(table.title, "Amostra de " + rows.length + " de " + table.rows.length + " registros. Base completa no Excel interno detalhado.",
        table.columns, widthsFor(table), rows);
    }
  }
  return pdf.finish();
}

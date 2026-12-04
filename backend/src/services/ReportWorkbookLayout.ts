import type ExcelJS from "exceljs";
import type { ReportCell, ReportTable } from "../domain/ManagementReport";

const listOfIds = /^\d+(?:, \d+)+$/;

type TableOptions = {
  headings: string[];
  rows: ReportCell[][];
  widths?: number[];
  percentColumn?: number;
};

type SheetOptions = TableOptions & { name: string; context: string };

function tableColumnWidths({ headings, rows, widths }: TableOptions) {
  return widths ?? headings.map((heading, index) => Math.min(68, Math.max(15, heading.length + 5,
    ...rows.slice(0, 120).map(row => String(row[index] ?? "").length + 2))));
}

function writeTitle(ws: ExcelJS.Worksheet, row: number, label: string, widths: number[]) {
  ws.mergeCells(row, 1, row, widths.length);
  const title = ws.getCell(row, 1);
  title.value = label;
  title.font = { name: "Aptos", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF19344F" } };
  title.alignment = { vertical: "middle", wrapText: true };
  const capacity = widths.reduce((sum, width) => sum + width, 0);
  ws.getRow(row).height = 9 + 14 * Math.max(1, Math.ceil(label.length / (capacity * .85)));
}

function reportSheet(book: ExcelJS.Workbook, name: string, context: string, columnWidths: number[], ySplit: number) {
  const ws = book.addWorksheet(name, { views: [{ state: "frozen", ySplit, showGridLines: false }] });
  columnWidths.forEach((width, index) => { ws.getColumn(index + 1).width = width; });
  writeTitle(ws, 1, context, columnWidths);
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:" + ySplit };
  return ws;
}

function appendReportTable(ws: ExcelJS.Worksheet, { headings, rows, percentColumn }: TableOptions, columnWidths: number[]) {
  const header = ws.addRow(headings);
  header.height = 10 + 13 * Math.max(...headings.map((heading, index) => Math.ceil(heading.length / ((columnWidths[index] ?? 20) - 3))));
  header.eachCell(cell => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7EEF8" } };
    cell.font = { bold: true, name: "Aptos", size: 10, color: { argb: "FF1A3654" } };
    cell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
  });
  rows.forEach((record, index) => {
    const row = ws.addRow(record);
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      cell.font = { name: "Aptos", size: 10, color: { argb: "FF23344A" } };
      cell.alignment = { horizontal: "left", vertical: "top", wrapText: !listOfIds.test(String(cell.value ?? "")) };
      if (column - 1 === percentColumn) cell.numFmt = "0.0%";
      if (index % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F8FC" } };
    });
    const lines = record.reduce<number>((max, value, column) => {
      const content = String(value ?? "");
      if (listOfIds.test(content)) return max;
      const usableWidth = (columnWidths[column] ?? 20) - 2;
      const lineCount = content.split(/\r?\n/).reduce((total, part) => total + Math.max(1, Math.ceil(part.length / usableWidth)), 0);
      return Math.max(max, lineCount);
    }, 1);
    row.height = Math.min(140, lines * 13 + 5);
  });
  if (!rows.length) ws.addRow(["Sem registros no recorte selecionado."]);
}

export function addReportSheet(book: ExcelJS.Workbook, options: SheetOptions) {
  const columnWidths = tableColumnWidths(options);
  const ws = reportSheet(book, options.name, options.context, columnWidths, 3);
  ws.addRow([]).height = 6;
  appendReportTable(ws, options, columnWidths);
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: ws.rowCount, column: options.headings.length } };
  return ws;
}

export function addReportAnalysisSheet(book: ExcelJS.Workbook, context: string, tables: ReportTable[]) {
  const sections = tables.filter(table => table.rows.length)
    .map(({ title, columns, rows, percentColumn }) => ({ title, headings: columns, rows, percentColumn }));
  if (!sections.length) return;

  const columnWidths: number[] = [];
  for (const section of sections) {
    tableColumnWidths(section).forEach((width, index) => {
      columnWidths[index] = Math.max(columnWidths[index] ?? 0, width);
    });
  }
  const ws = reportSheet(book, "Análise", context, columnWidths, 1);
  for (const section of sections) {
    ws.addRow([]).height = 8;
    writeTitle(ws, ws.rowCount + 1, section.title, columnWidths.slice(0, section.headings.length));
    appendReportTable(ws, section, columnWidths);
  }
}

import type ExcelJS from "exceljs";
import type { ReportCell } from "../domain/ManagementReport";

const listOfIds = /^\d+(?:, \d+)+$/;

type SheetOptions = {
  name: string;
  context: string;
  headings: string[];
  rows: ReportCell[][];
  widths?: number[];
  percentColumn?: number;
};

export function addReportSheet(book: ExcelJS.Workbook, { name, context, headings, rows, widths, percentColumn }: SheetOptions) {
  const ws = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
  ws.mergeCells(1, 1, 1, headings.length);
  const title = ws.getCell("A1");
  title.value = context;
  title.font = { name: "Aptos", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF19344F" } };
  title.alignment = { vertical: "middle", wrapText: true };
  const columnWidths = widths ?? headings.map((heading, index) => Math.min(68, Math.max(15, heading.length + 5,
    ...rows.slice(0, 120).map(row => String(row[index] ?? "").length + 2))));
  columnWidths.forEach((width, index) => { ws.getColumn(index + 1).width = width; });
  const capacity = columnWidths.reduce((sum, width) => sum + width, 0);
  ws.getRow(1).height = 9 + 14 * Math.max(1, Math.ceil(context.length / (capacity * .85)));
  ws.getRow(2).height = 6;
  const header = ws.getRow(3);
  header.values = headings;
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
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: Math.max(ws.rowCount, 3), column: headings.length } };
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:3" };
  return ws;
}

import ExcelJS from "exceljs";
import { sectorEvidenceLabels, sectorKindLabels, sectorScopeLabels } from "../domain/ClientSectorReport";
import { buildPdf, type ManagementPdfSection } from "./ManagementPdfService";
import type { SectorReportDocument } from "./ClientSectorReportService";

type Cell = string | number | null;
const int = new Intl.NumberFormat("pt-BR");
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = (value: string | null) => value ? dateTime.format(new Date(value)) : "";
const day = (value: string) => value.split("-").reverse().join("/");
const ids = (values: number[]) => values.join(", ");

function methodology(report: SectorReportDocument) {
  return [
    "Aberturas do Movidesk no período, no horário de Brasília. Status e prioridade refletem a posição atual.",
    "O setor vem da área de negócio, do departamento ou do módulo na hierarquia do serviço SIMER.",
    "O saldo anterior mostra atendimentos anteriores ao início do período que continuam abertos.",
    "Uma entrega exige conclusão oficial e versão de entrega registradas no Azure. A instalação no cliente é validada à parte.",
    "Assuntos semelhantes são agrupados na mesma rotina. A causa-raiz precisa ser confirmada.",
    `Relatos vêm do Movidesk. Indícios comparam sintoma e entrega da mesma rotina em até ${report.releaseReviewDays} dias.`,
    "Dados sem vínculo, área, data ou versão são apontados na cobertura do relatório.",
  ];
}

function indicators(r: SectorReportDocument): Array<[string, number]> {
  const s = r.summary;
  return [
    ["Atendimentos abertos no período", s.opened], ["Suporte", s.support], ["Melhoria", s.improvement],
    ["Adequação", s.adaptation], ["Pendências atuais no recorte", s.open], ["Saldo anterior ainda aberto", s.earlierOpen],
    ["Críticos ainda abertos", s.criticalOpen], ["Correções entregues", s.corrections], ["Evoluções entregues", s.evolutions],
    ["Grupos de assuntos recorrentes", s.recurrenceGroups], ["Casos após entrega para investigar", s.releaseCases],
  ];
}

function ticketRows(report: SectorReportDocument, rows: SectorReportDocument["tickets"]) {
  const current = new Set(report.tickets.map(ticket => ticket.id));
  return rows.map(ticket => [
    ticket.id, ticket.subject, date(ticket.openedAt), current.has(ticket.id) ? "Período" : "Saldo anterior",
    sectorKindLabels[ticket.kind], ticket.category, ticket.routine, ticket.service, ticket.status, ticket.priority,
    ticket.impact, ticket.owner, ticket.cause, ticket.declaredTaskId, ids(ticket.taskIds),
  ]);
}

export async function exportSectorWorkbook(report: SectorReportDocument) {
  const book = new ExcelJS.Workbook();
  book.creator = "TechLead Hub";
  const scope = `${report.scope.client} | ${report.sectorLabel} | ${day(report.scope.from)} a ${day(report.scope.to)}`;
  function sheet(name: string, headings: string[], rows: Cell[][], widths: number[]) {
    const ws = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
    ws.mergeCells(1, 1, 1, headings.length);
    ws.getCell("A1").value = scope;
    ws.getCell("A1").font = { name: "Aptos", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF19344F" } };
    ws.getRow(1).height = 24;
    widths.forEach((width, index) => { ws.getColumn(index + 1).width = width; });
    const header = ws.getRow(3);
    header.values = headings;
    header.eachCell(cell => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7EEF8" } };
      cell.font = { bold: true, name: "Aptos", color: { argb: "FF1A3654" } };
    });
    rows.forEach((record, index) => {
      const row = ws.addRow(record);
      row.eachCell(cell => {
        cell.font = { name: "Aptos", color: { argb: "FF23344A" } };
        cell.alignment = { vertical: "top", wrapText: true };
        if (index % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F8FC" } };
      });
      const lines = record.reduce<number>((max, value, column) =>
        Math.max(max, Math.ceil(String(value ?? "").length / (widths[column] ?? 20))), 1);
      row.height = Math.min(140, Math.max(20, lines * 15 + 4));
    });
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: Math.max(ws.rowCount, 3), column: headings.length } };
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:3" };
  }

  sheet("Resumo executivo", ["Indicador", "Quantidade"], indicators(report), [59, 22]);
  sheet("Evolução mensal", ["Mês", "Aberturas", "Suporte", "Melhorias", "Adequações", "Outras", "Correções entregues", "Evoluções entregues"],
    report.monthly.map(m => [m.month, m.total, m.support, m.improvement, m.adaptation, m.other, m.corrections, m.evolutions]), [14, 16, 16, 16, 16, 16, 25, 25]);
  sheet("Categorias", ["Categoria atual", "Atendimentos", "IDs Movidesk"],
    report.categories.map(group => [group.label, group.ticketIds.length, ids(group.ticketIds)]), [36, 17, 75]);
  sheet("Rotinas", ["Rotina", "Atendimentos", "Abertos", "IDs Movidesk"],
    report.themes.map(theme => [theme.routine, theme.ticketIds.length, theme.open, ids(theme.ticketIds)]), [42, 16, 16, 75]);
  sheet("Assuntos recorrentes", ["Assunto de referência", "Rotina", "Ocorrências", "Abertos", "Críticos", "IDs Movidesk"],
    report.recurrences.map(group => [group.title, group.routine, group.ticketIds.length, group.open, group.critical, ids(group.ticketIds)]), [56, 35, 15, 12, 12, 65]);
  const headings = ["ID Movidesk", "Assunto", "Abertura", "Origem", "Tipo", "Categoria atual", "Rotina", "Serviço", "Status atual", "Prioridade", "Evidência de impacto", "Responsável", "Causa registrada", "Tarefa informada", "Tarefas confirmadas"];
  const widths = [16, 52, 22, 18, 20, 23, 28, 44, 22, 15, 34, 29, 26, 20, 32];
  sheet("Atendimentos do período", headings, ticketRows(report, report.tickets), widths);
  sheet("Pendências atuais", headings, ticketRows(report, report.pending), widths);
  sheet("Casos críticos", headings, ticketRows(report, report.critical), widths);
  sheet("Entregas e tarefas", ["ID Azure", "Título", "Tipo", "Estado atual", "Conclusão oficial", "Versões de entrega", "Rotina", "Origem do vínculo", "Atendimentos"],
    report.tasks.map(task => [task.id, task.title, task.kind, task.state, date(task.closedAt), task.versions.join(", "), task.process, sectorScopeLabels[task.scopeEvidence], ids(task.ticketIds)]),
    [15, 52, 16, 23, 23, 34, 32, 34, 48]);
  sheet("Versões entregues", ["Versão", "Última conclusão", "Correções", "Evoluções", "IDs Azure"],
    report.versions.map(version => [version.version, date(version.latest), version.corrections, version.evolutions, ids(version.taskIds)]), [27, 25, 16, 16, 80]);
  sheet("Casos pós-entrega", ["ID Movidesk", "Abertura", "Rotina", "Evidência", "Versões", "Tarefas candidatas", "Leitura"],
    report.releaseCases.map(item => [item.ticketId, date(item.openedAt), item.routine, sectorEvidenceLabels[item.evidence], item.versions.join(", "), ids(item.taskIds), item.reason]),
    [16, 22, 34, 23, 30, 22, 72]);
  sheet("Plano de trabalho", ["Ponto de atenção", "Quantidade", "Ação proposta", "Atendimentos", "Tarefas"],
    report.gaps.map(gap => [gap.title, gap.count, gap.action, ids(gap.ticketIds), ids(gap.taskIds)]), [43, 14, 77, 54, 40]);
  sheet("Critérios", ["Critério", "Definição"], methodology(report).map((note, index) => [index + 1, note]), [16, 111]);
  return Buffer.from(await book.xlsx.writeBuffer());
}

function appendTable(sections: ManagementPdfSection[], title: string, subtitle: string, headings: string[], widths: number[], rows: Cell[][]) {
  const pageSize = 15;
  if (!rows.length) {
    sections.push({ title, subtitle, data: [], notes: ["Sem registros neste recorte."] });
    return;
  }
  const items = rows;
  for (let index = 0; index < items.length; index += pageSize) {
    sections.push({
      title, subtitle: items.length > pageSize ? `${subtitle} | ${index + 1} a ${Math.min(items.length, index + pageSize)} de ${items.length}` : subtitle,
      data: [], detail: { headings, widths, rows: items.slice(index, index + pageSize).map(row => row.map(value => String(value ?? ""))) },
    });
  }
}

export function exportSectorPdf(report: SectorReportDocument, clientCopy: boolean) {
  const sections: ManagementPdfSection[] = [];
  const target = clientCopy ? "Apresentação ao cliente" : "Coordenação";
  appendTable(sections, "Resumo executivo", `${target} | Posição de ${date(report.generatedAt)}`, ["Indicador", "Quantidade"], [590, 180], indicators(report).map(([label, n]) => [label, int.format(n)]));
  appendTable(sections, "Plano de trabalho com o setor", "Pontos para a reunião e ações propostas", ["Ponto de atenção", "Volume", "Ação proposta"],
    [240, 65, 465], report.gaps.map(gap => [gap.title, gap.count, gap.action]));
  appendTable(sections, "Evolução mensal", "Aberturas do Movidesk e entregas registradas no Azure",
    ["Mês", "Aberturas", "Suporte", "Melhoria", "Adequação", "Outras", "Correções", "Evoluções"],
    [100, 90, 90, 95, 100, 95, 100, 100],
    report.monthly.map(m => [m.month, m.total, m.support, m.improvement, m.adaptation, m.other, m.corrections, m.evolutions]));
  appendTable(sections, "Rotinas e assuntos recorrentes", "Grupos de sintomas na mesma rotina", ["Rotina", "Assunto / referência", "Casos", "Em aberto", "Atendimentos"],
    [145, 230, 65, 75, 255], report.recurrences.map(row => [row.routine, clientCopy ? row.publicTheme : row.title, row.ticketIds.length, row.open, ids(row.ticketIds)]));
  appendTable(sections, "Volume por rotina", "Atendimentos abertos no período", ["Rotina", "Atendimentos", "Ainda abertos"],
    [480, 140, 150], report.themes.map(row => [row.routine, row.ticketIds.length, row.open]));
  appendTable(sections, "Casos críticos", "Prioridade registrada e evidência de impacto", ["Atendimento", "Rotina / assunto", "Status atual", "Prioridade", "Impacto"],
    [93, 279, 135, 82, 181], report.critical.map(row => [
      row.id, clientCopy ? row.routine : row.subject, row.status, row.priority, row.impact,
    ]));
  appendTable(sections, "Correções e evoluções entregues", "Conclusão oficial e versão de entrega", ["Tipo", "Rotina / entrega", "Conclusão", "Versões", "Atendimentos"],
    [90, 235, 140, 165, 140], report.deliveries.map(task => [
      task.kind, clientCopy ? task.process : `#${task.id} ${task.title}`, date(task.closedAt), task.versions.join(", "), ids(task.ticketIds),
    ]));
  appendTable(sections, "Versões do período", "Uma mesma tarefa pode aparecer em mais de uma versão",
    ["Versão", "Última conclusão", "Correções", "Evoluções"], [280, 205, 140, 145],
    report.versions.map(row => [row.version, date(row.latest), row.corrections, row.evolutions]));
  appendTable(sections, "Atendimentos após atualização ou melhoria", "Relato e indício precisam de validação da origem", ["Atendimento", "Rotina", "Evidência", "Versões", "Leitura"],
    [100, 135, 125, 110, 300], report.releaseCases.map(row => [row.ticketId, row.routine, sectorEvidenceLabels[row.evidence], row.versions.join(", "), row.reason]));
  const ticketTable = (title: string, subtitle: string, rows: SectorReportDocument["tickets"]) => appendTable(
    sections, title, subtitle, ["Atendimento", "Abertura", "Rotina / assunto", "Tipo", "Status atual"],
    [91, 126, 289, 107, 157],
    rows.map(row => [row.id, date(row.openedAt), clientCopy ? row.routine : row.subject, sectorKindLabels[row.kind], row.status]),
  );
  ticketTable("Saldo anterior ainda aberto", "Aberturas anteriores ao período que continuam pendentes", report.pending.filter(ticket => !report.tickets.some(current => current.id === ticket.id)));
  ticketTable("Atendimentos do período", "Base para consulta na reunião", report.tickets);
  appendTable(sections, "Critérios e cobertura", "Como interpretar os indicadores", ["Critério", "Descrição"], [115, 655],
    methodology(report).map((note, index) => [index + 1, note]));
  return buildPdf({
    title: "Diagnóstico executivo por setor", period: `${day(report.scope.from)} a ${day(report.scope.to)}`,
    generatedBy: clientCopy ? "Equipe de Suporte SIMER" : "TechLead Hub",
    filters: `${report.scope.client} | Setor: ${report.sectorLabel}`, sections,
  });
}

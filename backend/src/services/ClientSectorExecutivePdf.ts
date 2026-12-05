import { sectorAdjustmentPeriodNote, sectorEvidenceLabels, sectorTaskKindLabel, type SectorGapKey } from "../domain/ClientSectorReport";
import { buildClientSectorBrief, sectorMonthLabel, sectorNumber } from "../domain/ClientSectorReportBrief";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { normalizeDomainText } from "../domain/TicketClassificationRules";
import { buildLandscapePdf, fillRect, measurePdfText as measure, text } from "./ReportPdfCanvas";
import type { SectorReportDocument } from "./ClientSectorReportService";

type Commands = string[];
type Cell = string | number;
type Column = { label: string; width: number; align?: "right" };
type Brief = ReturnType<typeof buildClientSectorBrief>;
type Scope = Pick<SectorReportDocument, "scope" | "sectorLabel" | "generatedAt" | "observedThrough">;
const margin = 42;
const width = 842 - margin * 2;
const middle = 421;
const navy = [0.08, 0.15, 0.24];
const ink = [0.13, 0.19, 0.28];
const muted = [0.28, 0.34, 0.42];
const blue = [0.16, 0.34, 0.66];
const lightBlue = [0.58, 0.67, 0.81];
const teal = [0.06, 0.43, 0.44];
const amber = [0.61, 0.28, 0.13];
const line = [0.86, 0.89, 0.93];
const surface = [0.95, 0.96, 0.98];
const paleTeal = [0.90, 0.96, 0.96];
const white = [1, 1, 1];
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const day = (date: string) => date.split("-").reverse().join("/");
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const actionLabels: Record<SectorGapKey, string> = {
  critical: "Priorizar os críticos",
  recurring: "Reduzir recorrências",
  release: "Investigar casos após entrega",
  delivery: "Confirmar as entregas",
  link: "Conferir vínculos",
  area: "Revisar classificação por setor",
};

function cleanPdfText(value: string) {
  return value.normalize("NFC").replace(/[–—]/g, "-").replace(/…/g, "...")
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\xFF\n]/g, " ");
}

function fit(value: string, available: number, size: number, bold: boolean, suffix = "") {
  const budget = available - measure(suffix, size, bold);
  let used = 0;
  let shortened = "";
  for (const char of value) {
    used += measure(char, size, bold);
    if (used > budget) break;
    shortened += char;
  }
  return shortened.trimEnd() + suffix;
}

function lines(value: string, available: number, size: number, bold: boolean, limit: number) {
  const wrapped: string[] = [];
  for (const paragraph of cleanPdfText(value).split("\n")) {
    let current = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = current ? current + " " + word : word;
      if (measure(next, size, bold) <= available) {
        current = next;
        continue;
      }
      if (current) wrapped.push(current);
      current = measure(word, size, bold) <= available ? word : fit(word, available, size, bold, "...");
    }
    wrapped.push(current);
  }
  if (wrapped.length > limit) wrapped[limit - 1] = fit(wrapped[limit - 1]!, available, size, bold, "...");
  return wrapped.slice(0, limit);
}

function block(commands: Commands, value: string, x: number, y: number, available: number, size: number, limit: number, bold = false, color = ink) {
  lines(value, available, size, bold, limit).forEach((part, index) =>
    text(commands, part, x, y - index * (size + 3), size, bold, color));
}

function centered(commands: Commands, value: string, x: number, y: number, size: number, bold: boolean, color: number[]) {
  text(commands, value, x - measure(value, size, bold) / 2, y, size, bold, color);
}

function right(commands: Commands, value: string, x: number, y: number, size: number, bold = false, color = ink) {
  text(commands, value, x - measure(value, size, bold), y, size, bold, color);
}

function heading(commands: Commands, value: string, x: number, y: number) {
  text(commands, value, x, y, 15, true, navy);
}

function page(context: Scope, title: string, index: number, total: number, draw: (commands: Commands) => void) {
  const commands: Commands = [];
  fillRect(commands, 0, 491, 842, 104, navy);
  fillRect(commands, middle - 24, 490, 48, 2.3, lightBlue);
  centered(commands, "Diagnóstico setorial | Diretoria e Coordenação", middle, 568, 10, false, [0.78, 0.83, 0.90]);
  centered(commands, title, middle, 532, 27, true, white);
  const name = lines(context.scope.client + " | " + context.sectorLabel, width, 10.5, false, 1)[0]!;
  centered(commands, name, middle, 508, 10.5, false, white);
  fillRect(commands, margin, 38, width, .7, line);
  text(commands, "TechLead Hub | Suporte SIMER", margin, 22, 9, false, muted);
  right(commands, "Página " + index + " de " + total, 842 - margin, 22, 9, false, muted);
  draw(commands);
  return commands.join("\n");
}

function table(commands: Commands, x: number, top: number, columns: Column[], rows: Cell[][], rowHeight: number, empty: string) {
  const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const headerHeight = 24;
  fillRect(commands, x, top - headerHeight, tableWidth, headerHeight, navy);
  let left = x;
  for (const column of columns) {
    if (column.align === "right") right(commands, column.label, left + column.width - 10, top - 15, 9, true, white);
    else text(commands, column.label, left + 10, top - 15, 9, true, white);
    left += column.width;
  }
  if (!rows.length) {
    block(commands, empty, x + 10, top - 45, tableWidth - 20, 10, 2, false, muted);
    return;
  }
  rows.forEach((row, index) => {
    const y = top - headerHeight - index * rowHeight;
    if (index % 2 === 0) fillRect(commands, x, y - rowHeight, tableWidth, rowHeight, surface);
    fillRect(commands, x, y - rowHeight, tableWidth, .4, line);
    let left = x;
    columns.forEach((column, columnIndex) => {
      const value = String(row[columnIndex] ?? "");
      const explicitLines = value.split("\n");
      if (column.align === "right") right(commands, value, left + column.width - 10, y - 17, 10, true);
      else if (explicitLines.length > 1) explicitLines.slice(0, 2).forEach((part, index) =>
        block(commands, part, left + 10, y - 15 - index * 12.8, column.width - 20, 9.8, 1, columnIndex === 0));
      else block(commands, value, left + 10, y - 15, column.width - 20, 9.8, 2, columnIndex === 0);
      left += column.width;
    });
  });
}

function openingsChart(commands: Commands, report: SectorReportDocument, brief: Brief, chartWidth: number) {
  heading(commands, "Aberturas por mês", margin, 351);
  const months = report.monthly.slice(-12);
  if (!months.length) {
    text(commands, "Sem meses observados no período.", margin, 318, 10, false, muted);
    return;
  }
  const x = margin + 28;
  const y = 185;
  const chartHeight = 122;
  const step = Math.max(1, Math.ceil(Math.max(...months.map(month => month.total)) / 4));
  const slot = (chartWidth - 28) / months.length;
  const barWidth = Math.min(25, slot * .6);
  const scale = chartHeight / (step * 4);
  for (let tick = 0; tick <= 4; tick++) {
    const value = tick * step;
    const level = y + value * scale;
    fillRect(commands, x, level, chartWidth - 28, .55, line);
    right(commands, sectorNumber(value), x - 6, level - 2.5, 7.8, false, muted);
  }
  let hasPartialMonth = false;
  months.forEach((month, index) => {
    const start = month.month + "-01";
    const last = new Date(start + "T00:00:00Z");
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const partial = start < report.scope.from || last.toISOString().slice(0, 10) > report.observedThrough;
    hasPartialMonth ||= partial;
    const label = monthName.format(new Date(start + "T00:00:00Z")).replace(".", "") + "/" + start.slice(2, 4);
    const center = x + (index + .5) * slot;
    if (month.total) fillRect(commands, center - barWidth / 2, y, barWidth, month.total * scale, partial ? lightBlue : blue);
    const labelValue = sectorNumber(month.total);
    if (measure(labelValue, 8.8, true) <= slot - 3) centered(commands, labelValue, center, y + month.total * scale + 5, 8.8, true, navy);
    centered(commands, label + (partial ? "*" : ""), center, 170, 8, false, muted);
  });
  let baseline = 151;
  if (hasPartialMonth || report.monthly.length > months.length) {
    const notes = [hasPartialMonth && "* Mês parcial", report.monthly.length > months.length && "Últimos 12 meses"].filter(Boolean);
    text(commands, notes.join(" | "), margin, baseline, 8.6, false, muted);
    baseline -= 15;
  }
  block(commands, brief.trend, margin, baseline, chartWidth, 9.8, 2, true, navy);
}

function summaryPage(commands: Commands, report: SectorReportDocument, brief: Brief) {
  const s = report.summary;
  const period = "Período de " + day(report.scope.from) + " a " + day(report.scope.to);
  const observed = report.scope.to !== report.observedThrough ? " | Dados até " + day(report.observedThrough) : "";
  text(commands, period + observed, margin, 467, 10, true, navy);
  right(commands, "Posição em " + dateTime.format(new Date(report.generatedAt)) + " (Brasília)", 842 - margin, 467, 10, false, muted);
  const metrics: Array<[string, number, number[]]> = [
    ["Aberturas no período", s.opened, blue],
    ["Pendências atuais", s.open, navy],
    ["Críticos em aberto", s.criticalOpen, s.criticalOpen ? amber : navy],
    ["Correções entregues", s.corrections, teal],
    ["Ajustes no período", s.adjustments, teal],
  ];
  const cardWidth = (width - 4 * 10) / 5;
  metrics.forEach(([label, value, color], index) => {
    const x = margin + index * (cardWidth + 10);
    fillRect(commands, x, 380, cardWidth, 70, surface);
    fillRect(commands, x, 380, cardWidth, 2.3, color);
    text(commands, sectorNumber(value), x + 13, 408, 25, true, color);
    block(commands, label, x + 13, 391, cardWidth - 26, 9.8, 1, false, ink);
  });

  openingsChart(commands, report, brief, 454);
  const x = 524;
  fillRect(commands, 510, 132, .7, 221, line);
  heading(commands, "Rotinas com mais aberturas", x, 351);
  const routines = report.themes.filter(row => normalizeDomainText(row.routine) !== "rotina nao informada").slice(0, 4);
  const total = routines[0]?.ticketIds.length ?? 1;
  if (!routines.length) text(commands, "Sem rotinas identificadas no período.", x, 321, 10, false, muted);
  routines.forEach((row, index) => {
    const y = 321 - index * 45;
    block(commands, row.routine, x, y, 232, 11, 1, true);
    right(commands, sectorNumber(row.ticketIds.length), 842 - margin, y, 12, true, blue);
    fillRect(commands, x, y - 13, 842 - margin - x, 4, surface);
    fillRect(commands, x, y - 13, (842 - margin - x) * row.ticketIds.length / total, 4, blue);
  });
  fillRect(commands, margin, 112, width, .7, line);
  heading(commands, "Perfil dos chamados", margin, 91);
  const profile: Array<[string, number]> = [
    ["Suporte", s.support], ["Bugs", s.bug], ["Ajustes", s.improvement + s.adaptation],
    ["Outros", s.opened - s.support - s.bug - s.improvement - s.adaptation],
  ];
  profile.forEach(([label, total], index) => {
    const x = margin + index * (width / profile.length);
    text(commands, label, x, 66, 10, false, muted);
    right(commands, sectorNumber(total), x + width / profile.length - 17, 65, 13, true, navy);
  });
}

function prioritiesPage(commands: Commands, report: SectorReportDocument, brief: Brief) {
  const criticalIds = new Set(report.critical.filter(ticket => ticket.open).map(ticket => ticket.id));
  const pending = [...brief.pending].sort((a, b) => Number(criticalIds.has(b.id)) - Number(criticalIds.has(a.id)) || b.age - a.age);
  const visiblePending = pending.slice(0, 5);
  heading(commands, "Pendências a tratar", margin, 464);
  const pendingNote = pending.length > visiblePending.length ? "Críticos e mais antigos | " + visiblePending.length + " de " + sectorNumber(pending.length)
    : "Críticos primeiro, seguidos dos casos mais antigos";
  text(commands, pendingNote, margin, 448, 9.6, false, muted);
  table(commands, margin, 434, [
    { label: "Chamado", width: 70 }, { label: "Rotina e situação", width: 240 }, { label: "Dias", width: 52, align: "right" },
  ], visiblePending.map(ticket => [
    "#" + ticket.id, ticket.routine + "\n" + (criticalIds.has(ticket.id) ? "Crítico | " : "") + ticket.status,
    sectorNumber(ticket.age),
  ]), 34, "Sem pendências abertas no recorte.");

  const grouped = new Map<string, { routine: string; tickets: Set<number>; groups: number; example: number }>();
  for (const row of report.recurrences) {
    const key = normalizeDomainText(row.routine);
    const entry = grouped.get(key) ?? { routine: row.routine, tickets: new Set(), groups: 0, example: row.ticketIds[0]! };
    row.ticketIds.forEach(id => entry.tickets.add(id));
    entry.groups++;
    grouped.set(key, entry);
  }
  const recurrences = [...grouped.values()].sort((a, b) => b.tickets.size - a.tickets.size || b.groups - a.groups);
  const visibleRecurrences = recurrences.slice(0, 5);
  const x = 424;
  heading(commands, "Rotinas com recorrência", x, 464);
  const recurrenceNote = recurrences.length > visibleRecurrences.length ? "5 principais rotinas | " : "";
  text(commands, recurrenceNote + sectorNumber(report.summary.recurrenceGroups) + " grupos no período", x, 448, 9.6, false, muted);
  table(commands, x, 434, [
    { label: "Rotina e exemplo", width: 252 }, { label: "Chamados", width: 70, align: "right" }, { label: "Grupos", width: 54, align: "right" },
  ], visibleRecurrences.map(row => [row.routine + "\nExemplo #" + row.example, sectorNumber(row.tickets.size), sectorNumber(row.groups)]),
  34, "Sem grupos de sintomas recorrentes no recorte.");

  heading(commands, "Encaminhamentos propostos", margin, 208);
  const actions = brief.actions.slice(0, 3);
  if (!actions.length) {
    text(commands, "Sem encaminhamentos pendentes pelos critérios do diagnóstico.", margin, 181, 10, false, muted);
    return;
  }
  const cardWidth = (width - (actions.length - 1) * 12) / actions.length;
  actions.forEach((action, index) => {
    const left = margin + index * (cardWidth + 12);
    fillRect(commands, left, 63, cardWidth, 127, index === 0 ? paleTeal : surface);
    block(commands, actionLabels[action.key], left + 13, 171, cardWidth - 26, 12, 1, true, navy);
    block(commands, action.action, left + 13, 151, cardWidth - 26, 10.2, 3);
    block(commands, action.owner, left + 13, 105, cardWidth - 26, 9.4, 2, true, ink);
    block(commands, action.when, left + 13, 76, cardWidth - 26, 9, 1, false, muted);
  });
}

function deliveriesPage(commands: Commands, report: SectorReportDocument) {
  const s = report.summary;
  const deliveries = report.deliveries.slice(0, 6);
  heading(commands, "Entregas mais recentes", margin, 464);
  if (deliveries.length) text(commands, deliveries.length + " de " + sectorNumber(report.deliveries.length) + " entregas com versão registrada", margin, 448, 9.6, false, muted);
  table(commands, margin, 434, [
    { label: "Task e tipo", width: 88 }, { label: "Entrega", width: 190 }, { label: "Versões", width: 105 }, { label: "Conclusão", width: 76 },
  ], deliveries.map(task => [
    "#" + task.id + "\n" + sectorTaskKindLabel(task), task.title, task.versions.join(", "),
    task.closedAt ? day(coordinationDayKey(new Date(task.closedAt))) : "",
  ]), 42, "Sem entregas com versão registrada no recorte.");
  const withoutVersion = s.evolutionsConcluded - s.evolutions;
  if (s.adjustments) {
    const versionNote = withoutVersion ? " | " + sectorNumber(withoutVersion) + " com versão a confirmar" : "";
    block(commands, sectorNumber(s.evolutionsConcluded) + " ajustes concluídos" + versionNote,
      margin, 135, 459, 10, 2, true, navy);
    text(commands, sectorNumber(s.adjustments - s.evolutionsConcluded) + " registrados como demanda no período",
      margin, 114, 9.8, false, muted);
  }

  const x = 521;
  const reports = report.releaseCases.filter(item => item.evidence === "reported").length;
  const temporal = report.releaseCases.length - reports;
  heading(commands, "Casos após atualização", x, 464);
  text(commands, sectorNumber(reports) + " relatos registrados | " + sectorNumber(temporal) + " indícios temporais", x, 448, 9.6, false, muted);
  table(commands, x, 434, [
    { label: "Exemplo", width: 67 }, { label: "Rotina e evidência", width: 212 },
  ], report.releaseCases.slice(0, 2).map(item => ["#" + item.ticketId, item.routine + "\n" + sectorEvidenceLabels[item.evidence]]),
  34, "Sem relatos ou indícios no recorte.");
  if (temporal > 0) block(commands, "Indícios consideram até " + report.releaseReviewDays + " dias após a entrega na mesma rotina e exigem validação.",
    x, 326, 279, 9.2, 2, false, muted);

  heading(commands, "Conferência dos dados", x, 278);
  const coverage: Array<[string, number]> = [
    ["Conclusões sem versão", report.coverage.withoutVersion],
    ["Vínculos de desenvolvimento a validar", report.coverage.unverifiedLinks],
    ["Chamados com rotina a identificar", report.coverage.unknownRoutine],
    ["Chamados do cliente sem setor", s.unclassifiedArea],
    ["Tarefas sem data de conclusão", report.coverage.withoutConclusionDate],
    ["Conclusões com versões divergentes", report.coverage.conflictingVersion],
  ];
  const warnings = coverage.filter(([, total]) => total > 0);
  if (!warnings.length) text(commands, "Sem itens de cobertura a conferir no recorte.", x, 251, 9.7, false, muted);
  warnings.forEach(([label, total], index) => {
    const y = 252 - index * 24;
    block(commands, label, x, y, 237, 9.8, 1);
    right(commands, sectorNumber(total), 842 - margin, y, 11, true, amber);
    fillRect(commands, x, y - 9, 279, .4, line);
  });
  if (report.coverage.sectorBySubject) {
    block(commands, sectorNumber(report.coverage.sectorBySubject) + " chamado(s) incluído(s) pelo assunto.",
      x, 252 - Math.max(warnings.length, 1) * 24, 279, 9.7, 2, false, muted);
  }

  fillRect(commands, margin, 57, width, 35, surface);
  text(commands, "Detalhes e metodologia em Relatórios Gerenciais > Diagnóstico executivo por setor > Excel interno detalhado.",
    margin + 13, 70, 10, false, navy);
}

function evolutionPage(commands: Commands, report: SectorReportDocument, brief: Brief) {
  const months = report.monthly.slice(-12);
  heading(commands, "Histórico mensal de chamados e entregas", margin, 464);
  text(commands, "Chamados abertos no Movidesk, correções entregues e ajustes do período", margin, 446, 10, false, muted);
  table(commands, margin, 427, [
    { label: "Mês", width: 108 }, { label: "Aberturas", width: 102, align: "right" },
    { label: "Suporte", width: 96, align: "right" }, { label: "Bugs", width: 80, align: "right" },
    { label: "Outros", width: 85, align: "right" }, { label: "Correções entregues", width: 150, align: "right" },
    { label: "Ajustes", width: 137, align: "right" },
  ], months.map(row => [
    sectorMonthLabel(row.month), row.total, row.support, row.bug, row.other, row.corrections, row.adjustments,
  ]), 23, "Sem meses observados no período.");
  const noteY = 427 - 24 - 23 * months.length - 30;
  block(commands, brief.trend, margin, Math.max(76, noteY), width, 10, 2, true);
  block(commands, sectorAdjustmentPeriodNote, margin, noteY - 21, width, 9, 2, false, muted);
  if (report.monthly.length > months.length) text(commands, "Últimos 12 meses. O histórico completo está no Excel.", margin, 55, 9, false, muted);
}

function recurrencePage(commands: Commands, report: SectorReportDocument) {
  heading(commands, "Sintomas recorrentes e criticidade", margin, 464);
  text(commands, "Principais grupos por quantidade, com exemplos para revisão", margin, 446, 10, false, muted);
  table(commands, margin, 427, [
    { label: "Rotina e assunto de referência", width: 377 }, { label: "Casos", width: 69, align: "right" },
    { label: "Abertos", width: 77, align: "right" }, { label: "Críticos", width: 69, align: "right" },
    { label: "Referências Movidesk", width: 166 },
  ], report.recurrences.slice(0, 4).map(row => [
    row.routine + "\n" + row.title, row.ticketIds.length, row.open, row.critical,
    row.ticketIds.slice(0, 3).map(id => "#" + id).join(", "),
  ]), 34, "Sem grupos de sintomas recorrentes no recorte.");

  heading(commands, "Evidências após atualização", margin, 243);
  block(commands, "Relatos e indícios devem ser validados com a versão instalada e os passos de reprodução.", margin, 225, width, 9.6, 2, false, muted);
  table(commands, margin, 204, [
    { label: "Chamado", width: 85 }, { label: "Rotina", width: 208 }, { label: "Evidência", width: 140 },
    { label: "Versões citadas", width: 147 }, { label: "Tarefas candidatas", width: 178 },
  ], report.releaseCases.slice(0, 4).map(item => [
    "#" + item.ticketId, item.routine, sectorEvidenceLabels[item.evidence], item.versions.join(", "),
    item.taskIds.slice(0, 3).map(id => "#" + id).join(", "),
  ]), 31, "Sem casos pós-entrega identificados no período.");
}

function followUpPage(commands: Commands, report: SectorReportDocument, brief: Brief) {
  heading(commands, "Idade das pendências", margin, 464);
  text(commands, "Dias corridos na posição do relatório", margin, 447, 10, false, muted);
  const criticalIds = new Set(report.critical.map(ticket => ticket.id));
  table(commands, margin, 429, [
    { label: "Faixa", width: 174 }, { label: "Chamados", width: 91, align: "right" }, { label: "Críticos", width: 74, align: "right" },
  ], brief.ageBands.map(band => [band.label, band.tickets.length, band.tickets.filter(ticket => criticalIds.has(ticket.id)).length]),
  34, "Sem pendências no recorte.");

  const x = 400;
  heading(commands, "Frentes ativas ligadas a pendências", x, 464);
  text(commands, sectorNumber(brief.activeTasks.length) + " tarefa(s) em andamento no recorte", x, 447, 10, false, muted);
  table(commands, x, 429, [
    { label: "Task", width: 72 }, { label: "Frente e situação", width: 247 }, { label: "Vínculos", width: 81, align: "right" },
  ], brief.activeTasks.slice(0, 4).map(task => ["#" + task.id, task.title + "\n" + (task.blocked ? "Bloqueio registrado" : task.state), task.ticketIds.length]),
  34, "Sem tarefas ativas ligadas às pendências selecionadas.");

  heading(commands, "Indicadores para a próxima revisão", margin, 231);
  text(commands, "Linha de base para pactuar metas e responsáveis", margin, 213, 10, false, muted);
  table(commands, margin, 194, [
    { label: "Indicador", width: 248 }, { label: "Linha de base", width: 179 }, { label: "Como medir", width: 331 },
  ], brief.followUp.map(row => [row.label, row.baseline, row.method]), 30, "Sem indicadores para acompanhar no recorte.");
}

export function exportClientSectorExecutivePdf(report: SectorReportDocument) {
  const brief = buildClientSectorBrief(report);
  const pages: Array<[string, (commands: Commands) => void]> = [
    ["Resumo executivo", commands => summaryPage(commands, report, brief)],
    ["Evolução do setor", commands => evolutionPage(commands, report, brief)],
    ["Prioridades da coordenação", commands => prioritiesPage(commands, report, brief)],
    ["Entregas e conferência", commands => deliveriesPage(commands, report)],
    ["Recorrência e evidências", commands => recurrencePage(commands, report)],
    ["Plano de acompanhamento", commands => followUpPage(commands, report, brief)],
  ];
  return buildLandscapePdf(pages.map(([title, draw], index) => page(report, title, index + 1, pages.length, draw)));
}

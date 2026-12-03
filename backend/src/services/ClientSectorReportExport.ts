import ExcelJS from "exceljs";
import { sectorEvidenceLabels, sectorKindLabels, sectorScopeLabels } from "../domain/ClientSectorReport";
import { buildClientSectorBrief, sectorMonthLabel, sectorNumber } from "../domain/ClientSectorReportBrief";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { ClientSectorPdfLayout } from "./ClientSectorPdfLayout";
import type { SectorReportDocument } from "./ClientSectorReportService";

type Cell = string | number | null;
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = (value: string | null) => value ? dateTime.format(new Date(value)) : "";
const day = (value: string) => value.split("-").reverse().join("/");
const ids = (values: number[]) => values.join(", ");

function methodology(report: SectorReportDocument) {
  return [
    "Aberturas do Movidesk no período observado, no horário de Brasília. Situação, idade e prioridade refletem a posição de geração.",
    "A comparação usa somente os dois últimos meses completos do recorte. Meses parciais continuam no histórico mensal.",
    "O setor vem da área de negócio, do departamento ou do módulo na hierarquia do serviço SIMER.",
    "O saldo anterior mostra atendimentos anteriores ao início do período que continuam abertos.",
    "Uma entrega exige conclusão oficial e versão de entrega registradas no Azure. A instalação no cliente é validada à parte.",
    "Assuntos semelhantes são agrupados na mesma rotina. A causa-raiz precisa ser confirmada.",
    `Relatos vêm do Movidesk. Indícios comparam sintoma e entrega da mesma rotina em até ${report.releaseReviewDays} dias.`,
    "A cobertura mostra registros a validar. O volume do cliente sem setor identificado é apurado separadamente.",
    "Papéis, próximos marcos e critérios de aceite são propostas para alinhamento entre as equipes.",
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
  const brief = buildClientSectorBrief(report);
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
  sheet("Leitura executiva", ["Dimensão", "Leitura"], [
    ["Público do arquivo", "Uso interno | Diretoria e Coordenação"],
    ["Período observado até", day(report.observedThrough)],
    ["Posição do estoque", date(report.generatedAt)],
    ["Comparação de meses completos", brief.trend],
    ["Concentração de aberturas", brief.leadingTheme],
    ["Prioridade para a reunião", brief.actions[0]?.action ?? "Sem tratativa proposta pelos critérios do diagnóstico."],
  ], [33, 102]);
  const criticalIds = new Set(report.critical.map(ticket => ticket.id));
  sheet("Idade das pendências", ["Faixa", "Atendimentos", "Críticos", "IDs Movidesk"],
    brief.ageBands.map(band => [band.label, band.tickets.length, band.tickets.filter(ticket => criticalIds.has(ticket.id)).length, ids(band.tickets.map(ticket => ticket.id))]),
    [25, 20, 16, 80]);
  sheet("Acompanhamento", ["Indicador", "Linha de base", "Como medir", "Meta pactuada", "Próxima revisão"],
    brief.followUp.map(item => [item.label, item.baseline, item.method, null, null]), [39, 44, 72, 24, 24]);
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
  const ageById = new Map(brief.pending.map(ticket => [ticket.id, ticket.age]));
  sheet("Pendências atuais", [...headings, "Dias em aberto"],
    ticketRows(report, brief.pending).map(row => [...row, ageById.get(Number(row[0])) ?? null]), [...widths, 19]);
  sheet("Casos críticos", headings, ticketRows(report, report.critical), widths);
  sheet("Entregas e tarefas", ["ID Azure", "Título", "Tipo", "Estado atual", "Conclusão oficial", "Versões de entrega", "Rotina", "Origem do vínculo", "Atendimentos"],
    report.tasks.map(task => [task.id, task.title, task.kind, task.state, date(task.closedAt), task.versions.join(", "), task.process, sectorScopeLabels[task.scopeEvidence], ids(task.ticketIds)]),
    [15, 52, 16, 23, 23, 34, 32, 34, 48]);
  sheet("Versões entregues", ["Versão", "Última conclusão", "Correções", "Evoluções", "IDs Azure"],
    report.versions.map(version => [version.version, date(version.latest), version.corrections, version.evolutions, ids(version.taskIds)]), [27, 25, 16, 16, 80]);
  sheet("Casos pós-entrega", ["ID Movidesk", "Abertura", "Rotina", "Evidência", "Versões", "Tarefas candidatas", "Leitura"],
    report.releaseCases.map(item => [item.ticketId, date(item.openedAt), item.routine, sectorEvidenceLabels[item.evidence], item.versions.join(", "), ids(item.taskIds), item.reason]),
    [16, 22, 34, 23, 30, 22, 72]);
  sheet("Plano de trabalho", ["Ponto de atenção", "Quantidade", "Ação proposta", "Papéis sugeridos", "Marco sugerido", "Evidência de aceite",
    "Atendimentos", "Tarefas", "Responsável pactuado", "Prazo pactuado", "Situação"],
    brief.actions.map(item => [item.title, item.count, item.action, item.owner, item.when, item.evidence, ids(item.ticketIds),
      ids(item.taskIds), null, null, "Proposta"]), [40, 14, 56, 40, 32, 55, 47, 30, 27, 23, 18]);
  sheet("Cobertura das fontes", ["Item a validar", "Quantidade"], coverageRows(report), [67, 19]);
  sheet("Critérios", ["Critério", "Definição"], methodology(report).map((note, index) => [index + 1, note]), [16, 111]);
  return Buffer.from(await book.xlsx.writeBuffer());
}

function coverageRows(report: SectorReportDocument): Array<[string, number]> {
  return [
    ["Conclusões do período sem versão de entrega", report.coverage.withoutVersion],
    ["Tarefas vinculadas sem data oficial de conclusão", report.coverage.withoutConclusionDate],
    ["Vínculos de desenvolvimento a validar", report.coverage.unverifiedLinks],
    ["Atendimentos do cliente sem setor identificado", report.summary.unclassifiedArea],
  ];
}

export function exportSectorPdf(report: SectorReportDocument, clientCopy: boolean) {
  const brief = buildClientSectorBrief(report);
  const scope = report.scope;
  const pdf = new ClientSectorPdfLayout({
    client: scope.client,
    sector: report.sectorLabel,
    audience: clientCopy ? "Apresentação ao cliente" : "Diretoria e Coordenação",
    period: `Período solicitado: ${day(scope.from)} a ${day(scope.to)} | Registros observados até ${day(report.observedThrough)}`,
    position: `Posição das pendências em ${date(report.generatedAt)} (horário de Brasília)`,
  });
  const summary = report.summary;
  const previousStock = summary.earlierOpen === 1 ? "1 pendência atual foi aberta antes do período analisado."
    : `${sectorNumber(summary.earlierOpen)} pendências atuais foram abertas antes do período analisado.`;
  pdf.overview([
    { label: "Aberturas no período", value: sectorNumber(summary.opened) },
    { label: "Pendências atuais", value: sectorNumber(summary.open) },
    { label: "Críticos em aberto", value: sectorNumber(summary.criticalOpen) },
    { label: "Correções entregues", value: sectorNumber(summary.corrections) },
    { label: "Evoluções entregues", value: sectorNumber(summary.evolutions) },
    { label: "Grupos de assuntos recorrentes", value: sectorNumber(summary.recurrenceGroups) },
  ], [
    { label: "Comportamento das aberturas", value: brief.trend },
    { label: "Concentração da demanda", value: brief.leadingTheme },
    { label: "Estoque anterior", value: previousStock },
    { label: "Primeiro encaminhamento proposto", value: brief.actions[0]?.action ?? "Sem tratativa proposta pelos critérios do diagnóstico." },
  ]);

  pdf.monthly(report.monthly.slice(-12).map(row => ({
    label: sectorMonthLabel(row.month), openings: row.total, deliveries: row.corrections + row.evolutions,
  })), brief.trend);

  pdf.table(clientCopy ? "Plano de trabalho conjunto" : "Encaminhamentos recomendados",
    "Papéis e marcos propostos para validação na reunião.",
    ["Foco", "Volume", "Ação proposta", "Condução e marco", "Evidência de aceite"],
    [135, 54, 210, 155, 216],
    brief.actions.map(item => [
      item.title, item.count, item.action, `${item.owner}. ${item.when}.`,
      [item.evidence, item.ticketIds.length ? `Chamados: ${ids(item.ticketIds)}.` : "",
        !clientCopy && item.taskIds.length ? `Tarefas: ${ids(item.taskIds)}.` : ""].filter(Boolean).join(" "),
    ]));
  pdf.table("Indicadores de acompanhamento", "Linha de base para pactuar metas e data de revisão com o setor.",
    ["Indicador", "Linha de base", "Como medir"], [225, 170, 375],
    brief.followUp.map(item => [item.label, item.baseline, item.method]));

  const criticalIds = new Set(report.critical.map(ticket => ticket.id));
  pdf.table("Idade do estoque em aberto", "Dias corridos desde a abertura, medidos na posição indicada no cabeçalho.",
    ["Faixa", "Atendimentos", "Críticos"], [450, 160, 160],
    brief.ageBands.map(band => [band.label, band.tickets.length, band.tickets.filter(ticket => criticalIds.has(ticket.id)).length]));
  pdf.table("Casos críticos", "Prioridade P1 ou bloqueio registrado. A situação corresponde à posição atual.",
    ["Atendimento e abertura", "Rotina e assunto", "Situação", "Prioridade", "Impacto registrado"],
    [125, 280, 130, 75, 160], report.critical.map(ticket => [
      `#${ticket.id} | ${date(ticket.openedAt)}`, clientCopy ? ticket.routine : `${ticket.routine} | ${ticket.subject}`,
      ticket.status, ticket.priority, ticket.impact ?? "Impacto a confirmar",
    ]), true);
  pdf.table("Saldo anterior ainda em aberto", "Pendências abertas antes do período, ordenadas da mais antiga à mais recente.",
    ["Atendimento e abertura", "Rotina e assunto", "Situação atual", "Dias em aberto"],
    [137, 343, 175, 115], brief.pending.filter(ticket => coordinationDayKey(new Date(ticket.openedAt)) < scope.from).map(ticket => [
      `#${ticket.id} | ${date(ticket.openedAt)}`, clientCopy ? ticket.routine : `${ticket.routine} | ${ticket.subject}`,
      ticket.status, ticket.age,
    ]), true);

  pdf.table("Frentes de desenvolvimento", "Correções e evoluções ativas ligadas a atendimentos em aberto do setor.",
    ["Tipo", "Rotina e tarefa", "Andamento", "Atendimentos relacionados"], [110, 280, 130, 250],
    brief.activeTasks.map(task => [
      task.kind, clientCopy ? task.process : `#${task.id} ${task.title}`,
      clientCopy ? (task.blocked ? "Bloqueio registrado" : "Em aberto") : task.state,
      ids(task.ticketIds),
    ]));
  pdf.table("Assuntos recorrentes", "Casos com sintomas agrupados na mesma rotina, com referência para investigação.",
    ["Rotina", "Assunto de referência", "Casos", "Em aberto", "Atendimentos relacionados"],
    [160, 210, 60, 65, 275], report.recurrences.map(row => [
      row.routine, clientCopy ? row.publicTheme : row.title, row.ticketIds.length, row.open, ids(row.ticketIds),
    ]));
  pdf.table("Demanda por rotina", "Volume de aberturas e pendências dentre os atendimentos do período.",
    ["Rotina", "Atendimentos", "Ainda abertos"], [470, 145, 155],
    report.themes.map(row => [row.routine, row.ticketIds.length, row.open]), true);
  pdf.table("Categorias dos atendimentos", "Classificação atual dos chamados abertos no período.",
    ["Categoria registrada no Movidesk", "Atendimentos"], [600, 170],
    report.categories.map(category => [category.label, category.ticketIds.length]), true);

  pdf.table("Correções e evoluções entregues", "Conclusão oficial e versão de entrega registradas no Azure.",
    ["Tipo", "Rotina e entrega", "Conclusão oficial", "Versões", "Atendimentos relacionados"],
    [90, 215, 125, 145, 195], report.deliveries.map(task => [
      task.kind, clientCopy ? task.process : `#${task.id} ${task.title}`, date(task.closedAt), task.versions.join(", "), ids(task.ticketIds),
    ]));
  pdf.table("Versões do período", "Uma tarefa pode estar vinculada a mais de uma versão.",
    ["Versão", "Última conclusão", "Correções", "Evoluções"], [270, 200, 145, 155],
    report.versions.map(row => [row.version, date(row.latest), row.corrections, row.evolutions]), true);
  pdf.table("Casos após atualização ou melhoria", `Relatos e indícios em até ${report.releaseReviewDays} dias na mesma rotina exigem validação da origem.`,
    ["Atendimento e abertura", "Rotina", "Evidência", "Versões", "Leitura", ...(clientCopy ? [] : ["Tarefas candidatas"])],
    clientCopy ? [118, 143, 116, 101, 292] : [111, 131, 103, 95, 230, 100],
    report.releaseCases.map(row => [
      `#${row.ticketId} | ${date(row.openedAt)}`, row.routine, sectorEvidenceLabels[row.evidence], row.versions.join(", "), row.reason,
      ...(clientCopy ? [] : [ids(row.taskIds)]),
    ]));

  pdf.table("Anexo | Evolução mensal completa", "Meses com zero e meses parciais do recorte observado.",
    ["Mês", "Aberturas", "Suporte", "Melhorias", "Adequações", "Outras", "Correções", "Evoluções"],
    [115, 90, 90, 95, 100, 90, 95, 95],
    report.monthly.map(row => [sectorMonthLabel(row.month), row.total, row.support, row.improvement, row.adaptation, row.other, row.corrections, row.evolutions]));
  const ages = new Map(brief.pending.map(ticket => [ticket.id, ticket.age]));
  const situation = (ticket: SectorReportDocument["tickets"][number]) => {
    const age = ages.get(ticket.id);
    return age === undefined ? ticket.status : `${ticket.status} | ${age} ${age === 1 ? "dia" : "dias"} em aberto`;
  };
  pdf.table("Anexo | Atendimentos do período", "Relação de chamados, com tempo em aberto na posição indicada no cabeçalho.",
    clientCopy
      ? ["Atendimento e abertura", "Rotina", "Tipo", "Categoria", "Situação atual"]
      : ["Atendimento e abertura", "Rotina e assunto", "Categoria e situação", "Responsável e causa", "Tarefas confirmadas"],
    clientCopy ? [135, 250, 115, 125, 145] : [117, 230, 148, 157, 118],
    report.tickets.map(ticket => clientCopy ? [
      `#${ticket.id} | ${date(ticket.openedAt)}`, ticket.routine, sectorKindLabels[ticket.kind], ticket.category, situation(ticket),
    ] : [
      `#${ticket.id} | ${date(ticket.openedAt)}`, `${ticket.routine} | ${ticket.subject}`,
      [sectorKindLabels[ticket.kind], ticket.category, situation(ticket)].filter(Boolean).join(" | "),
      [ticket.owner, ticket.cause].filter(Boolean).join(" | "), ids(ticket.taskIds),
    ]));
  pdf.table("Cobertura das informações", "Registros que precisam de conferência nas fontes.",
    ["Item a validar", "Quantidade"], [600, 170], coverageRows(report));
  pdf.table("Critérios de leitura", "Método e limites dos indicadores apresentados.",
    ["Critério", "Definição"], [100, 670], methodology(report).map((note, index) => [index + 1, note]));

  return pdf.finish();
}

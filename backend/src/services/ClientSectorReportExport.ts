import ExcelJS from "exceljs";
import {
  sectorAdjustmentPeriodNote, sectorConclusionSources, sectorEvidenceLabels, sectorKindLabels, sectorScopeLabels, sectorTaskKindLabel, sectorVersionSources,
} from "../domain/ClientSectorReport";
import { buildClientSectorBrief, sectorMonthLabel, sectorNumber } from "../domain/ClientSectorReportBrief";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { exportClientSectorExecutivePdf } from "./ClientSectorExecutivePdf";
import { ClientSectorPdfLayout } from "./ClientSectorPdfLayout";
import { addReportSheet } from "./ReportWorkbookLayout";
import type { SectorReportDocument } from "./ClientSectorReportService";

type Cell = string | number | null;
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = (value: string | null) => value ? dateTime.format(new Date(value)) : "";
const day = (value: string) => value.split("-").reverse().join("/");
const ratio = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const ids = (values: number[]) => values.join(", ");

function methodology(report: SectorReportDocument) {
  return [
    "Aberturas do Movidesk no período observado, no horário de Brasília. Situação, idade e prioridade refletem a posição de geração.",
    "A comparação usa somente os dois últimos meses completos do recorte. Meses parciais continuam no histórico mensal.",
    "O setor vem da área de negócio, do departamento ou do módulo na hierarquia do serviço SIMER.",
    "No Financeiro, quando falta a rotina no serviço, termos específicos do assunto sugerem a rotina. A origem consta na planilha interna.",
    "Ajustes reúnem melhorias e adequações dos chamados e as evoluções do Azure.",
    sectorAdjustmentPeriodNote,
    "O saldo anterior mostra atendimentos anteriores ao início do período que continuam abertos.",
    "A conclusão usa o encerramento do Azure ou a última mudança para um estado concluído. A versão pode vir do Azure ou de uma Task concluída no Movidesk com o mesmo ID.",
    "Os vínculos informados apenas no Movidesk ficam em conferência. A instalação da versão é validada com o cliente.",
    "Assuntos semelhantes são agrupados na mesma rotina. A causa-raiz precisa ser confirmada.",
    `Relatos vêm do Movidesk. Indícios comparam sintoma e entrega da mesma rotina em até ${report.releaseReviewDays} dias.`,
    "A cobertura mostra registros a validar. O volume do cliente sem setor identificado é apurado separadamente.",
    "Papéis, próximos marcos e critérios de aceite são propostas para alinhamento entre as equipes.",
  ];
}

const monthlyHeadings = ["Mês", "Aberturas", "Suporte", "Bugs", "Outros", "Correções entregues", "Ajustes"];
function monthlyValues(row: SectorReportDocument["monthly"][number]) {
  return [row.total, row.support, row.bug, row.other, row.corrections, row.adjustments];
}

function workbookTicketRows(report: SectorReportDocument, brief: ReturnType<typeof buildClientSectorBrief>) {
  const periodIds = new Set(report.tickets.map(ticket => ticket.id));
  const tickets = new Map([...report.tickets, ...report.pending].map(ticket => [ticket.id, ticket]));
  const ageById = new Map(brief.pending.map(ticket => [ticket.id, ticket.age]));
  const criticalIds = new Set(report.critical.map(ticket => ticket.id));
  const releasesByTicket = new Map(report.releaseCases.map(item => [item.ticketId, item]));
  const claimsByTicket = new Map(report.taskClaims.map(item => [item.ticketId, item]));
  return [...tickets.values()].map(ticket => {
    const release = releasesByTicket.get(ticket.id);
    const claim = claimsByTicket.get(ticket.id);
    const evidence = [
      ticket.impact,
      ticket.classificationEvidence ?? ticket.classificationReview?.evidence,
      ticket.routineSource === "subject" && "Rotina identificada pelo assunto",
      release && [sectorEvidenceLabels[release.evidence] + " após atualização", ...release.versions].join(" · "),
      claim && [`Vínculo a conferir com a Tarefa #${claim.taskId}`, claim.status, ...claim.versions].filter(Boolean).join(" · "),
    ].filter(Boolean).join(" | ");
    return [
      ticket.id, ticket.subject, date(ticket.openedAt), periodIds.has(ticket.id) ? "Período" : "Saldo anterior",
      ticket.routine, sectorKindLabels[ticket.kind], ticket.category, ticket.status, ageById.get(ticket.id) ?? null,
      ticket.priority, criticalIds.has(ticket.id) ? "Sim" : null, ticket.owner, ticket.cause, ids(ticket.taskIds), evidence || null,
    ];
  });
}

function workbookDevelopmentRows(report: SectorReportDocument): Cell[][] {
  const adjustmentMonths = new Map(report.adjustments.flatMap(adjustment =>
    adjustment.taskId === null ? [] : [[adjustment.taskId, adjustment.month] as const]));
  const tickets = new Map(report.tickets.map(ticket => [ticket.id, ticket]));
  const taskRows: Cell[][] = report.tasks.map(task => {
    const evidence = [
      sectorScopeLabels[task.scopeEvidence], task.nature?.evidence,
      task.conclusionSource === "state" && sectorConclusionSources.state,
      task.versionSource === "movidesk" && sectorVersionSources.movidesk,
      task.conflictingVersion && "Divergência de versões registradas",
      task.closedAt && !task.versions.length && "Versão a confirmar",
    ].filter(Boolean).join(" | ");
    return [
      task.id, task.title, sectorTaskKindLabel(task), task.state, adjustmentMonths.get(task.id) ?? null,
      date(task.closedAt), task.versions.join(", "), task.process, ids(task.ticketIds), evidence,
    ];
  });
  for (const adjustment of report.adjustments) {
    if (adjustment.taskId !== null) continue;
    const ticket = tickets.get(adjustment.ticketIds[0]!)!;
    taskRows.push([
      null, ticket.subject, "Ajuste", ticket.status, adjustment.month, null, null, ticket.routine, ids(adjustment.ticketIds),
      ticket.classificationEvidence ?? "Solicitação registrada no Movidesk",
    ]);
  }
  return taskRows;
}

export async function exportSectorWorkbook(report: SectorReportDocument) {
  const book = new ExcelJS.Workbook();
  const brief = buildClientSectorBrief(report);
  book.creator = "TechLead Hub";
  const scope = `${report.scope.client} | ${report.sectorLabel} | ${day(report.scope.from)} a ${day(report.scope.to)}`;
  function sheet(name: string, headings: string[], rows: Cell[][], widths: number[], percentColumn?: number) {
    return addReportSheet(book, { name, context: scope, headings, rows, widths, percentColumn });
  }
  const s = report.summary;
  sheet("Resumo executivo", ["Indicador", "Resultado", "Leitura"], [
    ["Aberturas no período", s.opened, brief.trend],
    ["Pendências atuais", s.open, `${sectorNumber(s.earlierOpen)} abertas antes do período`],
    ["Críticos em aberto", s.criticalOpen, "Prioridade P1 ou bloqueio registrado"],
    ["Correções entregues", s.corrections, "Conclusão oficial com versão registrada"],
    ["Ajustes no período", s.adjustments, `${sectorNumber(s.evolutionsConcluded)} concluídos no Azure`],
    ["Assuntos recorrentes", s.recurrenceGroups, "Grupos de sintomas semelhantes na mesma rotina"],
    ["Casos após atualização", s.releaseCases, "Relatos e indícios por atendimento"],
    ...coverageRows(report).filter(([, total]) => total).map(([label, total]): Cell[] => [label, total, null]),
    ["Dados observados até", day(report.observedThrough), `Posição do estoque em ${date(report.generatedAt)}`],
    ["Critério de Ajustes", null, sectorAdjustmentPeriodNote],
  ], [49, 19, 95]);
  sheet("Histórico mensal", monthlyHeadings, report.monthly.map(row => [row.month, ...monthlyValues(row)]),
    [16, 16, 14, 12, 14, 23, 15]);
  sheet("Atendimentos",
    ["ID Movidesk", "Assunto", "Abertura", "Origem", "Rotina", "Tipo apurado", "Categoria Movidesk", "Status", "Dias em aberto",
      "Prioridade", "Crítico", "Responsável", "Causa registrada", "Tarefas confirmadas", "Evidências e vínculos a conferir"],
    workbookTicketRows(report, brief), [16, 52, 22, 18, 30, 18, 23, 21, 17, 14, 12, 26, 27, 26, 68]);
  sheet("Desenvolvimento",
    ["ID Azure", "Assunto", "Tipo", "Situação", "Mês do ajuste", "Conclusão oficial", "Versões", "Rotina", "IDs Movidesk", "Evidências"],
    workbookDevelopmentRows(report), [16, 52, 14, 22, 17, 23, 32, 28, 31, 65]);

  const recurringByRoutine = new Map<string, string>();
  for (const row of report.recurrences) {
    if (!recurringByRoutine.has(row.routine)) recurringByRoutine.set(row.routine, row.title);
  }
  sheet("Rotinas", ["Rotina", "Aberturas", "Abertos", "Participação", "Recorrentes", "Críticos", "Pós-entrega", "Assunto recorrente principal"],
    brief.routines.map(row => [
      row.routine, row.total, row.open, row.share, row.recurring, row.critical, row.afterRelease, recurringByRoutine.get(row.routine) ?? null,
    ]), [40, 16, 14, 18, 16, 14, 16, 59], 3);
  sheet("Plano de trabalho", ["Ponto de atenção", "Quantidade", "Ação proposta", "Papéis sugeridos", "Marco sugerido", "Evidência de aceite",
    "Atendimentos", "Tarefas", "Responsável pactuado", "Prazo pactuado", "Situação"],
    brief.actions.map(item => [item.title, item.count, item.action, item.owner, item.when, item.evidence, ids(item.ticketIds),
      ids(item.taskIds), null, null, "Proposta"]), [40, 14, 56, 40, 32, 55, 47, 30, 27, 23, 18]);
  return Buffer.from(await book.xlsx.writeBuffer());
}

function coverageRows(report: SectorReportDocument): Array<[string, number]> {
  return [
    ["Rotinas identificadas pelo assunto", report.coverage.routineBySubject],
    ["Atendimentos com rotina a identificar", report.coverage.unknownRoutine],
    ["Conclusões do período sem versão de entrega", report.coverage.withoutVersion],
    ["Conclusões com divergência de versões registradas", report.coverage.conflictingVersion],
    ["Tarefas vinculadas sem data oficial de conclusão", report.coverage.withoutConclusionDate],
    ["Vínculos de desenvolvimento a validar", report.coverage.unverifiedLinks],
    ["Tarefas com conclusão e versão no Movidesk, vínculo a validar", report.coverage.movideskCompletedWithoutConfirmation],
    ["Atendimentos do cliente sem setor identificado", report.summary.unclassifiedArea],
  ];
}

export function exportSectorPdf(report: SectorReportDocument, clientCopy: boolean) {
  if (!clientCopy) return exportClientSectorExecutivePdf(report);

  const brief = buildClientSectorBrief(report);
  const scope = report.scope;
  const pdf = new ClientSectorPdfLayout({
    client: scope.client,
    sector: report.sectorLabel,
    audience: "Apresentação ao cliente",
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
    { label: "Ajustes no período", value: sectorNumber(summary.adjustments) },
    { label: "Grupos de assuntos recorrentes", value: sectorNumber(summary.recurrenceGroups) },
  ], [
    { label: "Comportamento das aberturas", value: brief.trend },
    { label: "Concentração da demanda", value: brief.leadingTheme },
    { label: "Estoque anterior", value: previousStock },
    ...(summary.adjustments ? [{
      label: "Situação dos ajustes",
      value: `${sectorNumber(summary.evolutionsConcluded)} concluídos no Azure e ${sectorNumber(summary.adjustments - summary.evolutionsConcluded)} registrados como demanda no período.`,
    }] : []),
    { label: "Primeiro encaminhamento proposto", value: brief.actions[0]?.action ?? "Sem tratativa proposta pelos critérios do diagnóstico." },
  ]);

  pdf.monthly(report.monthly.slice(-12).map(row => ({
    label: sectorMonthLabel(row.month), openings: row.total, deliveries: row.corrections + row.evolutions,
  })), brief.trend);

  pdf.table("Plano de trabalho conjunto",
    "Papéis e marcos propostos para validação na reunião.",
    ["Foco", "Volume", "Ação proposta", "Condução e marco", "Evidência de aceite"],
    [135, 54, 210, 155, 216],
    brief.actions.map(item => [
      item.title, item.count, item.action, `${item.owner}. ${item.when}.`,
      [item.evidence, item.ticketIds.length ? `Chamados: ${ids(item.ticketIds)}.` : ""].filter(Boolean).join(" "),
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
      `#${ticket.id} | ${date(ticket.openedAt)}`, ticket.routine,
      ticket.status, ticket.priority, ticket.impact ?? "Impacto a confirmar",
    ]), true);
  if (brief.pending.length) {
    pdf.table("Pendências do setor", "Chamados ainda abertos, ordenados por tempo de espera.",
      ["Atendimento", "Rotina", "Situação", "Dias em aberto"], [128, 345, 180, 117],
      brief.pending.map(ticket => ["#" + ticket.id, ticket.routine, ticket.status, ticket.age]), true);
  }
  pdf.table("Saldo anterior ainda em aberto", "Pendências abertas antes do período, ordenadas da mais antiga à mais recente.",
    ["Atendimento e abertura", "Rotina e assunto", "Situação atual", "Dias em aberto"],
    [137, 343, 175, 115], brief.pending.filter(ticket => coordinationDayKey(new Date(ticket.openedAt)) < scope.from).map(ticket => [
      `#${ticket.id} | ${date(ticket.openedAt)}`, ticket.routine,
      ticket.status, ticket.age,
    ]), true);

  pdf.table("Frentes de desenvolvimento", "Correções e ajustes ativos ligados a atendimentos em aberto do setor.",
    ["Tipo", "Rotina e tarefa", "Andamento", "Atendimentos relacionados"], [110, 280, 130, 250],
    brief.activeTasks.map(task => [
      sectorTaskKindLabel(task), task.process, task.blocked ? "Bloqueio registrado" : "Em aberto",
      ids(task.ticketIds),
    ]));
  pdf.table("Assuntos recorrentes", "Casos com sintomas agrupados na mesma rotina, com referência para investigação.",
    ["Rotina", "Assunto de referência", "Casos", "Em aberto", "Atendimentos relacionados"],
    [160, 210, 60, 65, 275], report.recurrences.map(row => [
      row.routine, row.publicTheme, row.ticketIds.length, row.open, ids(row.ticketIds),
    ]));
  pdf.table("Demanda por rotina", "Participação no recorte e chamados que exigem acompanhamento.",
    ["Rotina", "Atendimentos", "Participação", "Ainda abertos", "Recorrentes", "Críticos", "Pós-entrega"], [249, 90, 93, 88, 87, 76, 87],
    brief.routines.map(row => [row.routine, row.total, ratio.format(row.share), row.open, row.recurring, row.critical, row.afterRelease]), true);
  pdf.table("Correções e ajustes entregues", "Conclusão oficial no Azure e versão de entrega registrada.",
    ["Tipo", "Rotina e entrega", "Conclusão oficial", "Versões", "Atendimentos relacionados"],
    [90, 215, 125, 145, 195], report.deliveries.map(task => [
      sectorTaskKindLabel(task), task.process, date(task.closedAt), task.versions.join(", "), ids(task.ticketIds),
    ]));
  const adjustmentsWithoutVersion = report.concludedInPeriod.filter(task => task.kind === "Evolução" && !task.versions.length);
  if (adjustmentsWithoutVersion.length) {
    pdf.table("Ajustes concluídos com versão a confirmar", "Conclusão oficial no Azure. A versão de entrega está em conferência.",
      ["Tipo", "Rotina e entrega", "Conclusão oficial", "Atendimentos relacionados"], [100, 240, 165, 265],
      adjustmentsWithoutVersion.map(task => [sectorTaskKindLabel(task), task.process, date(task.closedAt), ids(task.ticketIds)]), true);
  }
  pdf.table("Versões do período", "Uma tarefa pode estar vinculada a mais de uma versão.",
    ["Versão", "Última conclusão", "Correções", "Ajustes"], [270, 200, 145, 155],
    report.versions.map(row => [row.version, date(row.latest), row.corrections, row.evolutions]), true);
  pdf.table("Casos após atualização", `Relatos e indícios em até ${report.releaseReviewDays} dias na mesma rotina exigem validação da origem.`,
    ["Atendimento e abertura", "Rotina", "Evidência", "Versões", "Leitura"],
    [118, 143, 116, 101, 292],
    report.releaseCases.map(row => [
      `#${row.ticketId} | ${date(row.openedAt)}`, row.routine, sectorEvidenceLabels[row.evidence], row.versions.join(", "), row.reason,
    ]));

  pdf.table("Anexo | Histórico mensal", sectorAdjustmentPeriodNote, monthlyHeadings, [122, 102, 95, 77, 86, 151, 137],
    report.monthly.map(row => [sectorMonthLabel(row.month), ...monthlyValues(row)]));
  const ages = new Map(brief.pending.map(ticket => [ticket.id, ticket.age]));
  const situation = (ticket: SectorReportDocument["tickets"][number]) => {
    const age = ages.get(ticket.id);
    return age === undefined ? ticket.status : `${ticket.status} | ${age} ${age === 1 ? "dia" : "dias"} em aberto`;
  };
  pdf.table("Anexo | Atendimentos do período", "Relação de chamados, com tempo em aberto na posição indicada no cabeçalho.",
    ["Atendimento e abertura", "Rotina", "Tipo", "Categoria", "Situação atual"],
    [162, 222, 115, 125, 146],
    report.tickets.map(ticket => [
      `#${ticket.id} | ${date(ticket.openedAt)}`, ticket.routine, sectorKindLabels[ticket.kind], ticket.category, situation(ticket),
    ]));
  pdf.table("Cobertura das informações", "Origem da rotina e registros que precisam de conferência nas fontes.",
    ["Indicador", "Quantidade"], [600, 170], coverageRows(report));
  pdf.table("Critérios de leitura", "Método e limites dos indicadores apresentados.",
    ["Critério", "Definição"], [100, 670], methodology(report).map((note, index) => [index + 1, note]));

  return pdf.finish();
}

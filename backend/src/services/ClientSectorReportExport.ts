import ExcelJS from "exceljs";
import {
  sectorAdjustmentPeriodNote, sectorConclusionSources, sectorEvidenceLabels, sectorKindLabels, sectorScopeLabels, sectorTaskKindLabel, sectorVersionSources,
} from "../domain/ClientSectorReport";
import { buildClientSectorBrief, sectorNumber } from "../domain/ClientSectorReportBrief";
import { addReportSheet } from "./ReportWorkbookLayout";
import type { SectorReportDocument } from "./ClientSectorReportService";

type Cell = string | number | null;
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = (value: string | null) => value ? dateTime.format(new Date(value)) : "";
const day = (value: string) => value.split("-").reverse().join("/");
const ids = (values: number[]) => values.join(", ");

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
      ticket.sectorSource === "subject" ? "Incluído no recorte pelo assunto" : ticket.routineSource === "subject" && "Rotina identificada pelo assunto",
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
    ["Atendimentos incluídos no recorte pelo assunto", report.coverage.sectorBySubject],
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

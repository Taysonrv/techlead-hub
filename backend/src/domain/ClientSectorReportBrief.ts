import type { ClientSectorReport, SectorGapKey } from "./ClientSectorReport";
import { coordinationDateBoundary, coordinationDayKey } from "./CoordinationPeriod";

const dayMs = 86_400_000;
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" });
const integer = new Intl.NumberFormat("pt-BR");
const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export const sectorMonthLabel = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));
export const sectorNumber = (value: number) => integer.format(value);

const proposals: Record<SectorGapKey, { owner: string; when: string; evidence: string }> = {
  critical: {
    owner: "Coordenação SIMER e responsável pelo setor",
    when: "Na primeira tratativa",
    evidence: "Impacto e usuários afetados registrados. Contorno ou prazo de solução comunicado ao setor.",
  },
  recurring: {
    owner: "Suporte SIMER e usuários-chave",
    when: "Na próxima revisão acordada",
    evidence: "Causa-raiz validada com casos de exemplo e ação preventiva testada na rotina.",
  },
  release: {
    owner: "Suporte, desenvolvimento e usuário-chave",
    when: "Após reproduzir o caso",
    evidence: "Versão instalada, data da atualização e cenário de teste registrados no chamado.",
  },
  delivery: {
    owner: "Coordenação e desenvolvimento",
    when: "Na revisão das entregas",
    evidence: "Data oficial de conclusão e versão de entrega registradas onde aplicável.",
  },
  link: {
    owner: "Suporte SIMER",
    when: "Na revisão dos vínculos",
    evidence: "Chamados e tarefas relacionados identificados nas duas fontes.",
  },
  area: {
    owner: "Coordenação e responsável pelo setor",
    when: "Antes da próxima medição",
    evidence: "Classificação revisada com a área de negócio ou rotina confirmada.",
  },
};

export function buildClientSectorBrief(report: ClientSectorReport) {
  const asOf = coordinationDayKey(new Date(report.generatedAt));
  const completeMonths = report.monthly.filter(row => {
    const firstDay = `${row.month}-01`;
    const lastDay = new Date(`${firstDay}T00:00:00Z`);
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
    return firstDay >= report.scope.from && lastDay.toISOString().slice(0, 10) <= report.observedThrough && row.month < asOf.slice(0, 7);
  });
  const latest = completeMonths.at(-1) ?? null;
  const previous = completeMonths.at(-2) ?? null;
  const comparison = latest && previous ? {
    latest, previous,
    difference: latest.total - previous.total,
    variation: previous.total ? (latest.total - previous.total) / previous.total * 100 : null,
  } : null;
  const difference = comparison?.difference ?? 0;
  const magnitude = Math.abs(difference);
  const change = difference === 0 ? "Mesmo volume"
    : `${sectorNumber(magnitude)} ${magnitude === 1 ? "abertura" : "aberturas"} a ${difference > 0 ? "mais" : "menos"}`;
  const trend = comparison
    ? `${sectorMonthLabel(comparison.previous.month)} (${sectorNumber(comparison.previous.total)}) e ${sectorMonthLabel(comparison.latest.month)} (${sectorNumber(comparison.latest.total)}). ${change}${comparison.variation === null ? "" : ` (${percent.format(comparison.variation)}%)`}.`
    : "A comparação fica disponível com dois meses completos dentro do período observado.";

  const currentDay = coordinationDateBoundary(asOf)!;
  const pending = report.pending.map(ticket => ({
    ...ticket, age: Math.max(0, Math.floor((currentDay.getTime() - coordinationDateBoundary(coordinationDayKey(new Date(ticket.openedAt)))!.getTime()) / dayMs)),
  })).sort((a, b) => b.age - a.age || a.id - b.id);
  const ageBands = [
    { label: "Até 7 dias", tickets: pending.filter(ticket => ticket.age <= 7) },
    { label: "8 a 30 dias", tickets: pending.filter(ticket => ticket.age >= 8 && ticket.age <= 30) },
    { label: "31 a 60 dias", tickets: pending.filter(ticket => ticket.age >= 31 && ticket.age <= 60) },
    { label: "Mais de 60 dias", tickets: pending.filter(ticket => ticket.age > 60) },
  ];
  const pendingIds = new Set(pending.map(ticket => ticket.id));
  const activeTasks = report.tasks.filter(task => task.active && task.ticketIds.some(id => pendingIds.has(id)))
    .sort((a, b) => Number(b.blocked) - Number(a.blocked) || a.id - b.id);
  const recurringIds = new Set(report.recurrences.flatMap(group => group.ticketIds));
  const recurrenceCount = recurringIds.size;
  const releaseIds = new Set(report.releaseCases.map(item => item.ticketId));
  const criticalIds = new Set(report.critical.map(ticket => ticket.id));
  const routines = report.themes.map(theme => ({
    ...theme,
    total: theme.ticketIds.length,
    share: report.summary.opened ? theme.ticketIds.length / report.summary.opened : 0,
    recurring: theme.ticketIds.filter(id => recurringIds.has(id)).length,
    critical: theme.ticketIds.filter(id => criticalIds.has(id)).length,
    afterRelease: theme.ticketIds.filter(id => releaseIds.has(id)).length,
  }));
  const topRoutine = report.themes[0];
  const leadingTheme = topRoutine && report.summary.opened
    ? `${topRoutine.routine} concentra ${sectorNumber(topRoutine.ticketIds.length)} de ${sectorNumber(report.summary.opened)} aberturas (${percent.format(topRoutine.ticketIds.length / report.summary.opened * 100)}%).`
    : "O recorte não tem aberturas classificadas por rotina.";
  const followUp = [
    {
      label: "Aberturas no último mês completo",
      baseline: latest ? `${sectorNumber(latest.total)} em ${sectorMonthLabel(latest.month)}` : "Sem mês completo no período observado",
      method: "Comparar aberturas mensais do mesmo setor e da mesma carteira.",
    },
    {
      label: "Atendimentos com sintomas recorrentes",
      baseline: report.summary.opened
        ? `${sectorNumber(recurrenceCount)} de ${sectorNumber(report.summary.opened)} (${percent.format(recurrenceCount / report.summary.opened * 100)}%)`
        : "Sem aberturas no período observado",
      method: "Dividir os chamados em grupos de sintomas recorrentes pelo total de aberturas do recorte.",
    },
    {
      label: "Casos críticos em aberto",
      baseline: sectorNumber(report.summary.criticalOpen),
      method: "Acompanhar os chamados em aberto com prioridade P1 ou bloqueio registrado.",
    },
    {
      label: "Estoque anterior em aberto",
      baseline: sectorNumber(report.summary.earlierOpen),
      method: "Revisar a saída dos chamados que já estavam abertos antes do período.",
    },
  ];

  const evolutionsByNature = { adaptation: 0, improvement: 0, unclassified: 0 };
  for (const task of report.concludedInPeriod) {
    if (task.kind === "Evolução") evolutionsByNature[task.nature?.kind ?? "unclassified"]++;
  }
  const evolutionNatureSummary = `Adequações ${sectorNumber(evolutionsByNature.adaptation)} · Melhorias ${sectorNumber(evolutionsByNature.improvement)} · A classificar ${sectorNumber(evolutionsByNature.unclassified)}`;
  const adaptationsByEvidence = report.tickets.filter(ticket => ticket.kind === "adaptation" && ticket.classificationEvidence).length;

  return {
    comparison, trend, leadingTheme, pending, ageBands, activeTasks, followUp, routines,
    evolutionsByNature, evolutionNatureSummary, adaptationsByEvidence,
    actions: report.gaps.map(gap => ({ ...gap, ...proposals[gap.key] })),
  };
}

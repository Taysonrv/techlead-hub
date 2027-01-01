import { coordinationDayKey, coordinationMonthKey } from "./CoordinationPeriod";
import { hasQualityField, qualityTaskCompleted, qualityTicketFinalized, qualityTicketOpen } from "./OperationalQualityEvidence";
import { classifyLeadershipSla } from "./TechnicalLeadershipRules";
import { REPORT_ADJUSTMENT_LABEL, reportAdjustmentType } from "./ReportAdjustment";
import { normalizeDomainText } from "./TicketClassificationRules";
import type { ManagementInsight } from "../services/ManagementInsightService";

export const managementReportTitles = {
  executive: "Histórico e Saúde do Cliente",
  analysts: "Analistas e Produtividade",
  sla: "SLA e Atendimento",
  clients: "Clientes",
  development: "Correções de Suporte",
  versions: "Versões",
  "operational-causes": "Causas e Soluções de Contorno",
  "operational-errors": "Erro Operacional por Área",
} as const;

export type ReportScope = keyof typeof managementReportTitles;

export const managementFilterLabels = {
  client: "Cliente",
  analyst: "Analista",
  category: "Categoria",
  ticketStatus: "Status do atendimento",
  workItemType: "Tipo de tarefa",
  azureState: "Estado da tarefa",
  version: "Versão",
} as const;

export type ReportFilters = Partial<Record<keyof typeof managementFilterLabels, string>>;
export type ReportCell = string | number | null;
export type ReportMetric = { label: string; value: number | string; detail?: string };
export type ReportTable = {
  title: string;
  sheet: string;
  columns: string[];
  rows: ReportCell[][];
  percentColumn?: number;
  count?: number;
};
export type ReportTimeline = {
  title: string;
  series: string[];
  months: Array<{ month: string; values: number[] }>;
};
export type ManagementReport = {
  scope: ReportScope;
  title: string;
  from: string;
  to: string;
  filters: ReportFilters;
  generatedAt: string;
  basis: string;
  records: number;
  metrics: ReportMetric[];
  timeline: ReportTimeline;
  tables: ReportTable[];
  details: ReportTable[];
  insights: ManagementInsight[];
};

export type ManagementTicket = {
  projectSla?: string;
  supportSla?: "within" | "outside" | "unmeasured" | "excluded";
  movideskId: number;
  subject: string;
  client: string | null;
  owner: string | null;
  category: string | null;
  status: string;
  baseStatus: string | null;
  cause: string | null;
  businessArea: string | null;
  department: string | null;
  serviceThirdLevel: string | null;
  serviceSecondLevel: string | null;
  taskNumber: number | null;
  createdDate: Date;
  resolvedDate: Date | null;
  closedDate: Date | null;
  dueDate: Date | null;
  solutionSlaIndicator: string | null;
  resolvedInFirstCall?: boolean | null;
  reopenedDate?: Date | null;
};

export type ManagementTask = {
  id: number;
  title: string;
  client: string | null;
  workItemType: string;
  state: string;
  movideskTicket: number | null;
  prioritized: boolean | null;
  blockedProcess: boolean | null;
  azureClosedAt: Date | null;
  createdAt: Date;
  versions: string[];
};

export type ReportSelection = { scope: ReportScope; from: Date; to: Date; filters: ReportFilters };
const fallback = "Não informado";
const label = (value?: string | null) => value?.trim() || fallback;
const reportTypeLabel = (value?: string | null) => reportAdjustmentType(value) ? REPORT_ADJUSTMENT_LABEL : label(value);
const normalize = normalizeDomainText;
const share = (value: number, total: number) => total ? value / total : 0;
const ratioFormatter = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const monthFormatter = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });

export const reportMonthLabel = (month: string) => monthFormatter.format(new Date(month + "-01T00:00:00Z"));
export const reportDayLabel = (day: string) => day.split("-").reverse().join("/");

export function reportFiltersLabel(filters: ReportFilters) {
  const values = Object.entries(managementFilterLabels).flatMap(([key, name]) => {
    const selected = filters[key as keyof ReportFilters];
    return selected ? [name + " " + selected] : [];
  });
  return values.length ? values.join(" | ") : "Carteira operacional SIMER";
}

function ranked<T>(rows: T[], key: (row: T) => string) {
  const counts = new Map<string, { name: string; rows: T[] }>();
  for (const row of rows) {
    const name = key(row);
    const normalized = normalize(name);
    const current = counts.get(normalized) ?? { name, rows: [] };
    current.rows.push(row);
    counts.set(normalized, current);
  }
  return [...counts.values()].sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name, "pt-BR"));
}

function ranking<T>(name: string, firstColumn: string, rows: T[], key: (row: T) => string): ReportTable {
  const groups = ranked(rows, key);
  return {
    sheet: name, title: name, columns: [firstColumn, "Quantidade", "Participação"], percentColumn: 2,
    rows: groups.map(group => [group.name, group.rows.length, share(group.rows.length, rows.length)]),
  };
}

function situation(ticket: ManagementTicket) {
  const status = normalize(ticket.status);
  const base = normalize(ticket.baseStatus);
  if (qualityTicketOpen(ticket) || /^(abert[oa]|reabert[oa]|open|reopened)\b/.test(status)) return 0;
  if (!qualityTicketFinalized(ticket)) return 3;
  if (ticket.closedDate || base === "closed" || /^(fechad[oa]|closed)\b/.test(status)) return 2;
  return ticket.resolvedDate || base === "resolved" || /^(resolvid[oa]|resolved)\b/.test(status) ? 1 : 2;
}

function sla(ticket: ManagementTicket): number {
  if (ticket.supportSla) return ticket.supportSla === "within" ? 0 : ticket.supportSla === "outside" ? 1 : 2;
  if (ticket.projectSla) return ticket.projectSla === "within" ? 0 : ticket.projectSla === "outside" ? 1 : 2;
  const reported = normalize(ticket.solutionSlaIndicator);
  if (/\bnao\s+(?:foi\s+)?cumprid|\bnot met\b|\bexpired\b/.test(reported)) return 1;
  const official = classifyLeadershipSla(ticket.solutionSlaIndicator);
  if (official === "within" || /\bwithin\b|\bnot violated\b|\bmet\b|\batingid/.test(reported)) return 0;
  if (official === "outside") return 1;
  const completed = ticket.resolvedDate ?? ticket.closedDate;
  return completed && ticket.dueDate ? Number(completed > ticket.dueDate) : 2;
}

function groupedTickets(name: "Analistas" | "Clientes", tickets: ManagementTicket[], resolutions?: ManagementTicket[]): ReportTable {
  const analysts = name === "Analistas";
  const key = (ticket: ManagementTicket) => label(analysts ? ticket.owner : ticket.client);
  const groups = ranked(tickets, key);
  const count = new Map<string, number>();
  if (resolutions) {
    const present = new Set(groups.map(group => normalize(group.name)));
    for (const group of ranked(resolutions, key)) {
      const id = normalize(group.name);
      count.set(id, group.rows.length);
      if (!present.has(id)) groups.push({ name: group.name, rows: [] });
    }
  }
  return {
    sheet: name, title: resolutions ? name + " · Situação das entradas e resoluções do período" : name,
    columns: [analysts ? "Responsável" : "Cliente", "Aberturas", "Em aberto", "Resolvidos", "Fechados", "Outros estados",
      ...(resolutions ? ["% das entradas", "Resoluções no período"] : ["Participação"])],
    percentColumn: 6,
    rows: groups.map(group => [
      group.name, group.rows.length,
      group.rows.filter(item => situation(item) === 0).length,
      group.rows.filter(item => situation(item) === 1).length,
      group.rows.filter(item => situation(item) === 2).length,
      group.rows.filter(item => situation(item) === 3).length,
      share(group.rows.length, tickets.length),
      ...(resolutions ? [count.get(normalize(group.name)) ?? 0] : []),
    ]),
  };
}

function dateRange<T>(selection: ReportSelection, title: string, series: string[], rows: T[], date: (row: T) => Date, group: (row: T) => number): ReportTimeline {
  const timeline = new Map<string, number[]>();
  const first = coordinationMonthKey(selection.from);
  const last = coordinationMonthKey(selection.to);
  const cursor = new Date(first + "-01T00:00:00Z");
  for (let month = first; month <= last; month = cursor.toISOString().slice(0, 7)) {
    timeline.set(month, series.map(() => 0));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  for (const row of rows) {
    const values = timeline.get(coordinationMonthKey(date(row)));
    const index = group(row);
    if (values && index < values.length) values[index] = (values[index] ?? 0) + 1;
  }
  return { title, series, months: [...timeline].map(([month, values]) => ({ month, values })) };
}

export const isReportProblemCategory = (category?: string | null) => /^problema\b/.test(normalize(category));
const causeLabel = (ticket: ManagementTicket) => hasQualityField(ticket.cause, "cause") ? label(ticket.cause) : "Sem causa registrada";
const areaLabel = (ticket: ManagementTicket) => label(
  [ticket.businessArea, ticket.department, ticket.serviceThirdLevel, ticket.serviceSecondLevel].find(value => value?.trim()),
);
const displayedTicketSla = (ticket: ManagementTicket) => ticket.supportSla === "excluded" ? "Fora da regra" : ["Dentro do prazo", "Fora do prazo", "Sem medição"][sla(ticket)] ?? fallback;

export function buildManagementReport(selection: ReportSelection, sourceTickets: ManagementTicket[], tasks: ManagementTask[], now = new Date(), supportResolutions?: ManagementTicket[]): ManagementReport {
  const { scope, from, to, filters } = selection;
  const operational = scope === "operational-causes" || scope === "operational-errors";
  const azureOnly = scope === "development" || scope === "versions";
  const problemTickets = operational ? sourceTickets.filter(ticket => isReportProblemCategory(ticket.category)) : sourceTickets;
  const tickets = scope === "operational-errors"
    ? problemTickets.filter(ticket => normalize(ticket.cause) === "erro operacional")
    : problemTickets;
  const ticketCount = tickets.length;
  const byMonth = new Map<string, ManagementTicket[]>();
  for (const ticket of tickets) {
    const key = coordinationMonthKey(ticket.createdDate);
    const month = byMonth.get(key) ?? [];
    month.push(ticket);
    byMonth.set(key, month);
  }
  const metrics: ReportMetric[] = [];
  const tables: ReportTable[] = [];
  const details: ReportTable[] = [];
  const insights: ManagementInsight[] = [];
  let timeline: ReportTimeline;

  if (azureOnly) {
    const complete = tasks.filter(task => qualityTaskCompleted(task.state)).length;
    const prioritized = tasks.filter(task => task.prioritized).length;
    const blocked = tasks.filter(task => task.blockedProcess).length;
    metrics.push({ label: scope === "versions" ? "Itens com versão" : "Correções no período", value: tasks.length },
      { label: "Concluídos", value: complete },
      { label: "Priorizados", value: prioritized },
      { label: "Com bloqueio", value: blocked });
    timeline = dateRange(selection, "Criação mensal no Azure", ["Criados"], tasks, task => task.createdAt, () => 0);
    tables.push(ranking("Estados Azure", "Estado atual", tasks, task => label(task.state)),
      ranking("Tipos de tarefa", "Tipo", tasks, task => reportTypeLabel(task.workItemType)),
      versionTable(tasks));
    if (blocked) insights.push({ priority: "ALTA", topic: "Bloqueios registrados", finding: blocked + " item(ns) com bloqueio de processo.", recommendation: "Validar impacto, contorno e previsão para os itens sinalizados." });
  } else if (operational) {
    const errors = tickets.filter(ticket => normalize(ticket.cause) === "erro operacional").length;
    const areas = ranked(tickets, areaLabel);
    metrics.push({ label: scope === "operational-errors" ? "Erros operacionais" : "Problemas no período", value: ticketCount },
      { label: "Áreas registradas", value: areas.filter(area => area.name !== fallback).length },
      { label: "Pendências atuais", value: tickets.filter(ticket => situation(ticket) === 0).length });
    if (scope === "operational-causes") {
      metrics.push({ label: "Erros operacionais", value: errors });
      tables.push(ranking("Resumo Causas", "Causa", tickets, causeLabel));
      const remedies: Record<string, string> = {
        configuracao: "Revisar a parametrização e documentar a configuração validada.",
        "erro operacional": "Orientar a rotina e definir uma verificação preventiva.",
        "sefaz ou aplicativo de terceiros": "Registrar evidências e acompanhar a dependência externa.",
        "nao identificada": "Confirmar a causa com os registros de reprodução do problema.",
        "resolvido pelo usuario": "Validar a solução aplicada e registrar a orientação.",
        "sem causa registrada": "Completar a classificação após revisar o atendimento.",
      };
      tables.push({ sheet: "Ações por causa", title: "Prevenção e revisão por causa", columns: ["Causa", "Chamados", "Encaminhamento"],
        rows: ranked(tickets, causeLabel).map(cause => [
          cause.name, cause.rows.length, remedies[normalize(cause.name)] ?? "Revisar os casos e avaliar uma ação preventiva.",
        ]) });
      const causeAreas = ranked(tickets, causeLabel).flatMap(cause => ranked(cause.rows, areaLabel)
        .map(area => [cause.name, area.name, area.rows.length, share(area.rows.length, cause.rows.length)]));
      tables.push({ sheet: "Áreas por Causa", title: "Concentração de cada causa por área", columns: ["Causa", "Área", "Chamados", "% da causa"], rows: causeAreas, percentColumn: 3 });
    } else {
      tables.push(ranking("Áreas Erro Operacional", "Área", tickets, areaLabel));
    }
    const selectedCauses = ranked(tickets, causeLabel).slice(0, 3).map(cause => cause.name);
    const groupKeys = selectedCauses.map(normalize);
    timeline = scope === "operational-causes" && selectedCauses.length
      ? dateRange(selection, "Evolução mensal das causas", [...selectedCauses, "Demais causas"], tickets, ticket => ticket.createdDate,
        ticket => { const index = groupKeys.indexOf(normalize(causeLabel(ticket))); return index < 0 ? groupKeys.length : index; })
      : dateRange(selection, "Evolução mensal das ocorrências", ["Chamados"], tickets, ticket => ticket.createdDate, () => 0);
    if (scope === "operational-causes") {
      tables.push({ sheet: "Evolução Causas", title: "Aberturas mensais por causa", columns: ["Mês", "Causa", "Chamados"],
        rows: timeline.months.flatMap(month => ranked(byMonth.get(month.month) ?? [], causeLabel)
          .map(cause => [reportMonthLabel(month.month), cause.name, cause.rows.length])) });
    }
    if (scope === "operational-errors" && areas[0] && areas[0].name !== fallback) {
      insights.push({ priority: "MÉDIA", topic: "Área com maior incidência", finding: areas[0].name + " reúne " + areas[0].rows.length + " chamado(s).", recommendation: "Revisar os casos com a área e definir orientação ou treinamento para a rotina." });
    }
  } else {
    const open = tickets.filter(ticket => situation(ticket) === 0).length;
    const resolved = tickets.filter(ticket => situation(ticket) === 1).length;
    const closed = tickets.filter(ticket => situation(ticket) === 2).length;
    const eligible = supportResolutions?.filter(t => t.supportSla !== "excluded") ?? tickets;
    const withinSla = eligible.filter(ticket => sla(ticket) === 0).length;
    const outsideSla = eligible.filter(ticket => sla(ticket) === 1).length;
    const measured = withinSla + outsideSla;
    metrics.push({ label: "Aberturas no período", value: ticketCount }, { label: "Pendências atuais", value: open });
    if (scope === "sla" || scope === "executive" || scope === "clients") {
      metrics.push({ label: "Cumprimento do SLA", value: measured ? ratioFormatter.format(withinSla / measured) : "Sem medição",
        detail: withinSla + " de " + measured + " chamados medidos" });
      tables.push(ranking("SLA", "Resultado", eligible, displayedTicketSla));
    }
    if (scope === "sla") {
      metrics.push({ label: "Fora do prazo", value: outsideSla }, { label: "Sem medição", value: eligible.length - measured });
      timeline = dateRange(selection, supportResolutions ? "SLA por mês de resolução" : "SLA por mês de abertura",
        ["Dentro do prazo", "Fora do prazo", "Sem medição"], eligible, ticket => supportResolutions ? ticket.resolvedDate! : ticket.createdDate, sla);
    } else {
      metrics.push({ label: supportResolutions ? "Resoluções no período" : "Resolvidos e fechados", value: supportResolutions?.length ?? resolved + closed });
      const statuses = ["Em aberto", "Resolvidos", "Fechados"];
      if (open + resolved + closed < ticketCount) statuses.push("Outros estados");
      timeline = dateRange(selection, "Situação atual por mês de abertura", statuses, tickets,
        ticket => ticket.createdDate, situation);
    }
    if (scope === "executive" || scope === "analysts") tables.push(groupedTickets("Analistas", tickets, supportResolutions));
    if (scope === "executive" || scope === "clients") tables.push(groupedTickets("Clientes", tickets, supportResolutions));
    const categoryLabel = (ticket: ManagementTicket) => reportTypeLabel(ticket.category);
    tables.push(ranking("Categorias", "Categoria agrupada", tickets, categoryLabel),
      ranking("Situação dos chamados", "Status atual", tickets, ticket => label(ticket.status)));
    tables.push({ sheet: "Evolução Categorias", title: "Aberturas mensais por categoria", columns: ["Mês", "Categoria", "Aberturas"],
      rows: timeline.months.flatMap(month => ranked(byMonth.get(month.month) ?? [], categoryLabel)
        .map(category => [reportMonthLabel(month.month), category.name, category.rows.length])) });
    if (scope === "executive") {
      metrics.push({ label: "Correções de suporte", value: tasks.length, detail: "Criadas no recorte do Azure" });
      tables.push({ sheet: "Correções", title: "Acompanhamento das correções de suporte", columns: ["Indicador", "Tarefas"],
        rows: [
          ["Correções no período", tasks.length],
          ["Concluídas", tasks.filter(task => qualityTaskCompleted(task.state)).length],
          ["Priorizadas", tasks.filter(task => task.prioritized).length],
          ["Com bloqueio", tasks.filter(task => task.blockedProcess).length],
        ] }, ranking("Estados Azure", "Estado atual", tasks, task => label(task.state)), versionTable(tasks));
      const reopened = tickets.filter(ticket => ticket.reopenedDate).length;
      const firstContactBase = tickets.filter(ticket => ticket.resolvedInFirstCall != null).length;
      const firstContact = tickets.filter(ticket => ticket.resolvedInFirstCall === true).length;
      tables.push({ sheet: "Qualidade do atendimento", title: "Qualidade do atendimento", columns: ["Indicador", "Resultado", "Base"],
        rows: [
          ["Reaberturas registradas", reopened, "Chamados com data de reabertura registrada no Movidesk"],
          ["Resolução no primeiro contato", firstContactBase ? ratioFormatter.format(firstContact / firstContactBase) : "Sem medição",
            firstContact + " de " + firstContactBase + " registros preenchidos"],
          ["Cobertura de SLA", eligible.length ? ratioFormatter.format(measured / eligible.length) : "Sem medição", measured + " chamados medidos"],
        ] });
      if (ticketCount) {
        insights.push({ priority: open ? "MÉDIA" : "INFORMATIVA", topic: "Carteira de atendimentos",
          finding: open + " de " + ticketCount + " chamados permanecem abertos.",
          recommendation: "Revisar idade, impacto e recorrência das pendências na próxima reunião." });
      }
    }
    if ((scope === "executive" || scope === "sla") && eligible.length > measured) insights.push({
      priority: "MÉDIA", topic: "Cobertura da medição", finding: eligible.length - measured + " chamado(s) sem referência válida de SLA.",
      recommendation: "Conferir os registros pendentes de medição ao apresentar o percentual.",
    });
  }

  if (!azureOnly) details.push({
    sheet: "Atendimentos", title: "Atendimentos do recorte",
    columns: ["Chamado", "Assunto", "Cliente", "Responsável", "Abertura", "Status atual", "Categoria", "Área", "Causa", "SLA", "Tarefa"],
    rows: tickets.map(ticket => [ticket.movideskId, ticket.subject, ticket.client, ticket.owner, coordinationDayKey(ticket.createdDate),
      ticket.status, reportAdjustmentType(ticket.category) ? REPORT_ADJUSTMENT_LABEL : ticket.category,
      areaLabel(ticket), causeLabel(ticket), displayedTicketSla(ticket), ticket.taskNumber]),
  });
  if (supportResolutions && !azureOnly && !operational) details.push({
    sheet: "Resoluções", title: "Resoluções no período e SLA de solução",
    columns: ["Chamado", "Assunto", "Cliente", "Responsável", "Resolução", "Categoria", "SLA"],
    rows: supportResolutions.map(t => [t.movideskId, t.subject, t.client, t.owner, coordinationDayKey(t.resolvedDate!), t.category, displayedTicketSla(t)]),
  });
  if (azureOnly || scope === "executive") details.push({
    sheet: "Tarefas Azure", title: "Tarefas do recorte",
    columns: ["ID Azure", "Título", "Tipo", "Estado atual", "Cliente", "Data de referência", "Conclusão", "Versões", "Chamado", "Prioridade", "Bloqueio"],
    rows: tasks.map(task => [task.id, task.title, reportTypeLabel(task.workItemType), task.state, task.client, coordinationDayKey(task.createdAt),
      task.azureClosedAt ? coordinationDayKey(task.azureClosedAt) : null, task.versions.join(", ") || null, task.movideskTicket,
      task.prioritized ? "Sim" : "Não", task.blockedProcess ? "Sim" : "Não"]),
  });

  return {
    scope, title: managementReportTitles[scope], from: coordinationDayKey(from), to: coordinationDayKey(to), filters, generatedAt: now.toISOString(),
    basis: azureOnly ? "Data de criação da tarefa no Azure. Em registros sem essa data, vale a sincronização."
      : supportResolutions && !operational ? "Entradas pela abertura. Saídas e SLA de solução pela resolução no período." + (scope === "executive" ? " Correções pela criação no Azure." : "")
      : scope === "executive" ? "Abertura do chamado no Movidesk e criação da correção no Azure."
      : "Data de abertura do chamado no Movidesk. Situação e classificação na posição atual.",
    records: azureOnly ? tasks.length : (supportResolutions && !operational ? new Set([...tickets, ...supportResolutions].map(t => t.movideskId)).size : ticketCount) + (scope === "executive" ? tasks.length : 0),
    metrics, tables, details, insights, timeline,
  };
}

function versionTable(tasks: ManagementTask[]): ReportTable {
  const versions = tasks.flatMap(task => task.versions);
  const groups = ranked(versions, version => version);
  return { sheet: "Versões", title: "Tarefas por versão registrada", columns: ["Versão", "Tarefas"],
    rows: groups.map(group => [group.name, group.rows.length]) };
}

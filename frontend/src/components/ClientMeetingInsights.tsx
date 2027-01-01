import { slaTargets } from "../utils/timestampSla";
import { Box, Card, CardContent, Stack, Typography } from "@mui/material";
import { AssessmentOutlined } from "@mui/icons-material";
import type { ReactNode } from "react";
import { KpiGrid } from "./KpiGrid";
import { KpiCard } from "./KpiCard";
import { ExecutiveSection } from "./ExecutiveSection";
import { SelectableDonut, SelectableHorizontalBars, SelectableLines } from "./ExecutiveChartControls";
import { clientMovementTimeline, type ClientMeetingAnalytics, type WeeklyTicket } from "../utils/clientMeetingAnalytics";
import { formatCoordinationRange } from "../utils/coordinationPeriod";
import { semanticChartColors, chartPalette } from "../theme/chartPalette";
import type { ClientPeriods } from "./ClientPeriodFilter";

const br = (value: number) => value.toLocaleString("pt-BR");
const percentage = (value: number | null) => value === null ? "N/D" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const slaAccent = (value: number | null, target: number) => value === null ? undefined
  : value >= target ? semanticChartColors.positive : semanticChartColors.overdue;

type Inspect<T> = (key: string, title: string, tickets: T[], detail?: string) => void;
type Metric<T> = {
  key: string; title: string; value: ReactNode; detail: string; info: string; tickets: T[]; accent?: string;
};

export function ClientMeetingInsights<T extends WeeklyTicket>({ analysisFor, periods, selectedClient, inspect }: {
  analysisFor: (key: string) => ClientMeetingAnalytics<T>;
  periods: ClientPeriods;
  selectedClient: string;
  inspect: Inspect<T>;
}) {
  const summary = analysisFor("meeting-summary");
  const critical = summary.pending.filter(ticket => /^cr[ií]tica$/i.test(ticket.urgency?.trim() ?? "")).length;
  const opened = analysisFor("opened");
  const resolved = analysisFor("resolved");
  const bugs = analysisFor("bug-opened");
  const pending = analysisFor("public-pending");
  const reopened = analysisFor("reopened").reopened;
  const response = analysisFor("response-sla").responseSla;
  const solution = analysisFor("solution-sla").solutionSla;
  const firstCall = analysisFor("first-contact").firstCall;
  const csat = analysisFor("csat").csat;
  const coverage = analysisFor("measurements");
  const movement = clientMovementTimeline(analysisFor("movements"));
  const pendingTimeline = clientMovementTimeline(analysisFor("pending-openings"));
  const pendingGroups = analysisFor("pending-distribution");
  const groups = selectedClient ? pendingGroups.pendingByOwner : pendingGroups.pendingByClient;
  const groupTitle = selectedClient ? "Pendências públicas por responsável" : "Pendências públicas por cliente";
  const status = analysisFor("pending-status").pendingByStatus;
  const ages = analysisFor("pending-age").pendingByAge;
  const parts = (rows: Array<{ name: string; value: number }>) => rows.map((row, index) =>
    ({ name: row.name, value: row.value, color: chartPalette[index % chartPalette.length]! }));
  const previous = (value: number, analysis: ClientMeetingAnalytics<T>) =>
    br(value) + " no período anterior · " + formatCoordinationRange(analysis.previousRange);

  const demand: Metric<T>[] = [
    { key: "opened", title: "Abertos no período", value: br(opened.opened.current), detail: previous(opened.opened.previous, opened),
      info: "Tickets pela data de abertura no Movidesk.", tickets: opened.opened.currentTickets },
    { key: "resolved", title: "Resolvidos no período", value: br(resolved.resolved.current), detail: previous(resolved.resolved.previous, resolved),
      info: "Tickets pela data de resolução. Inclui atendimentos abertos anteriormente e reabertos depois.", tickets: resolved.resolved.currentTickets,
      accent: semanticChartColors.positive },
    { key: "bug-opened", title: "Categoria Bug", value: br(bugs.bug.current), detail: previous(bugs.bug.previous, bugs),
      info: "Tickets abertos no intervalo classificados na categoria Bug do Movidesk.", tickets: bugs.bug.currentTickets },
    { key: "public-pending", title: "Pendências públicas do período", value: br(pending.pending.length), detail: "Chamados abertos no intervalo e ainda pendentes",
      info: "Tickets públicos com status atual Novo, Em atendimento ou Parado, pela data de abertura.", tickets: pending.pending,
      accent: semanticChartColors.attention },
    { key: "reopened", title: "Tickets reabertos no período", value: br(reopened.length), detail: "Última reabertura registrada no Movidesk",
      info: "Conta uma vez cada ticket com última data de reabertura no intervalo.", tickets: reopened },
  ];

  const quality: Metric<T>[] = [
    { key: "response-sla", title: "SLA de 1ª resposta", value: percentage(response.percentage),
      detail: br(response.within) + " de " + br(response.measured) + " no prazo", tickets: response.measuredTickets,
      info: "Aberturas no intervalo com data de resposta e prazo mensuráveis.", accent: slaAccent(response.percentage, slaTargets.response) },
    { key: "solution-sla", title: "SLA de solução", value: percentage(solution.percentage),
      detail: br(solution.within) + " de " + br(solution.measured) + " no prazo", tickets: solution.measuredTickets,
      info: "Resoluções no intervalo com data de solução e prazo mensuráveis.", accent: slaAccent(solution.percentage, slaTargets.solution) },
    { key: "first-contact", title: "Resolução no primeiro contato", value: percentage(firstCall.percentage),
      detail: br(firstCall.count) + " de " + br(firstCall.measured) + " resolvidos com marcação", tickets: firstCall.tickets,
      info: "Proporção das resoluções do período marcadas como primeiro contato pelo Movidesk." },
    { key: "csat", title: "Satisfação do cliente (CSAT)", value: percentage(csat.percentage),
      detail: csat.measured ? br(csat.positive) + " de " + br(csat.measured) + " avaliações positivas" : "Sem avaliações com resposta no intervalo",
      tickets: csat.tickets, info: "Percentual de notas 4 e 5 entre respostas de pesquisa recebidas no intervalo." },
  ];

  const renderMetric = ({ key, title, value, detail, info, tickets, accent }: Metric<T>) =>
    <KpiCard key={key} title={title} value={value} subtitle={detail} info={info} accent={accent}
      footer={periods.control(key, title)} metadata={{ source: "Movidesk", periodRule: formatCoordinationRange(periods.rangeFor(key)) }}
      onClick={() => inspect(key, title, tickets)} />;

  return <Box sx={{ mb: 2 }}>
    <ExecutiveSection appearance="neutral" title="Resultados do atendimento" icon={<AssessmentOutlined />}
      subtitle={(selectedClient || "Carteira SIMER") + " · Demanda, qualidade e pendências"}>
      <Card variant="outlined" sx={{ mb: 2, borderRadius: 2 }}>
        <CardContent>
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap", mb: .8 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Síntese gerencial</Typography>
            {periods.control("meeting-summary", "Síntese gerencial")}
          </Stack>
          <Typography sx={{ fontWeight: 750 }}>
            {br(summary.opened.current)} abertura(s) e {br(summary.resolved.current)} resolução(ões) no período.
            {" "}{br(summary.pending.length)} chamado(s) público(s) aberto(s) no intervalo continuam pendentes, com {br(critical)} de urgência crítica.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>
            Diferença entre eventos de resolução e abertura de {br(summary.resolved.current - summary.opened.current)} atendimento(s).
          </Typography>
        </CardContent>
      </Card>
      <KpiGrid sx={{ gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" }, mb: 2 }}>
        {demand.map(renderMetric)}
      </KpiGrid>
      <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 1 }}>Qualidade e efetividade do atendimento</Typography>
      <KpiGrid sx={{ gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, mb: 2 }}>
        {quality.map(renderMetric)}
      </KpiGrid>
      <Box sx={{ p: 1.5, mb: 2, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap", mb: .5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Cobertura das medições</Typography>
          {periods.control("measurements", "Cobertura das medições")}
        </Stack>
        <Typography variant="body2" color="text.secondary">
          SLA de resposta em {br(coverage.responseSla.measured)} de {br(coverage.opened.current)} aberturas.
          {" "}SLA de solução em {br(coverage.solutionSla.measured)} de {br(coverage.resolved.current)} resoluções.
          {" "}Primeiro contato preenchido em {br(coverage.firstCall.measured)} de {br(coverage.firstCall.eligible)} resoluções.
        </Typography>
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "1fr 1fr" }, gap: 2, mb: 2 }}>
        <SelectableLines title="Evolução da demanda e resolutividade" description="Aberturas pela criação e resoluções pela data de solução."
          action={periods.control("movements", "Evolução da demanda e resolutividade")}
          data={movement.map(row => ({ month: row.key, label: row.label, opened: row.opened.length, resolved: row.resolved.length, bugs: row.bugs.length }))}
          series={[{ key: "opened", name: "Abertos", color: "#197350" }, { key: "resolved", name: "Resolvidos", color: "#316885" },
            { key: "bugs", name: "Categoria Bug", color: "#BD7229" }]}
          onInspect={(key, series) => {
            const row = movement.find(item => item.key === key);
            if (row) inspect("movements", "Movimentação em " + row.label, row[series as "opened" | "resolved" | "bugs"]);
          }} />
        <SelectableLines title="Pendências públicas por data de abertura" description="Chamados ainda pendentes, agrupados pela data em que foram abertos."
          action={periods.control("pending-openings", "Pendências públicas por data de abertura")}
          data={pendingTimeline.map(row => ({ month: row.key, label: row.label, pending: row.pending.length }))}
          series={[{ key: "pending", name: "Ainda pendentes", color: "#BD7229" }]}
          onInspect={key => {
            const row = pendingTimeline.find(item => item.key === key);
            if (row) inspect("pending-openings", "Pendências abertas em " + row.label, row.pending);
          }} />
        <SelectableHorizontalBars title={groupTitle} description="Chamados públicos abertos no intervalo e ainda pendentes."
          action={periods.control("pending-distribution", groupTitle)} parts={parts(groups)}
          onInspect={name => inspect("pending-distribution", "Pendências · " + name, groups.find(row => row.name === name)?.tickets ?? [])} />
        <SelectableDonut title="Situação das pendências públicas" description="Situação atual dos chamados públicos abertos no intervalo."
          action={periods.control("pending-status", "Situação das pendências públicas")} parts={parts(status)}
          onInspect={name => inspect("pending-status", "Pendências · " + name, status.find(row => row.name === name)?.tickets ?? [])} />
      </Box>
      <SelectableHorizontalBars title="Antiguidade das pendências públicas"
        description="Idade atual dos chamados públicos que foram abertos no intervalo e continuam pendentes."
        action={periods.control("pending-age", "Antiguidade das pendências públicas")} parts={parts(ages)}
        onInspect={name => inspect("pending-age", "Pendências · " + name, ages.find(row => row.name === name)?.tickets ?? [])} />
    </ExecutiveSection>
  </Box>;
}

import { Box, Button, Stack } from "@mui/material";
import { CallReceivedRounded, CheckCircleOutlined, PendingActionsOutlined, LayersOutlined, ChevronRightRounded } from "@mui/icons-material";
import { KpiCard } from "../../components/KpiCard";
import { KpiGrid } from "../../components/KpiGrid";
import { ResultTrend } from "../../components/ResultCharts";
import { teamAttention, withinTeamPeriod } from "../../utils/teamResultsAnalytics";
import { Panel } from "./Panel";
import { interval, number, palette, type Props } from "./shared";

const delta = (now: number, then: number) => {
  const diff = now - then;
  return number(then) + " antes · " + (diff === 0 ? "sem mudança" : (diff > 0 ? "+" : "") + number(diff));
};

function Movement({ results, inspect }: Props) {
  const { chart, opened, resolved, grain } = results;
  const series = [{ key: "abertos", name: "Abertos", color: palette[1] }, { key: "resolvidos", name: "Resolvidos", color: palette[0] }] as const;
  const show = (key: string, metric: string) => {
    const bucket = chart.find(b => b.date === key);
    if (!bucket || !series.some(item => item.key === metric)) return;
    const entries = metric === "abertos";
    const rows = (entries ? opened : resolved).filter(t => withinTeamPeriod(entries ? t.createdDate : t.resolvedDate, bucket.start, bucket.end));
    inspect((entries ? "Abertos" : "Resolvidos") + " · " + interval(bucket.start, bucket.end), rows);
  };
  const gap = opened.length - resolved.length;
  const summary = gap ? number(Math.abs(gap)) + (gap > 0 ? " a mais em entradas" : " a mais em resoluções") : "Volumes iguais";
  return <Panel id="team-results-trend" title="Entradas e resoluções" accent={palette[1]}
    subtitle={grain === "month" ? "Por mês" : grain === "week" ? "Por intervalo de até 7 dias" : "Por dia de ocorrência"}
    info="A resolução conta na data em que ocorreu, inclusive para chamados antigos. A diferença entre os volumes não mede a variação do backlog.">
    <ResultTrend summary={summary} series={[...series]} columns={chart.length <= 7} onInspect={show}
      data={chart.map(b => ({ key: b.date, label: b.label, abertos: b.abertos, resolvidos: b.resolvidos }))} />
  </Panel>;
}

export function Overview({ results, inspect, asOf, presenting }: Props & { asOf: Date; presenting: boolean }) {
  const { opened, resolved, pendingOpened, backlog, stopped, comparison } = results;
  const attention = teamAttention(backlog, asOf);
  const cards = [
    { title: "Abertos no período", rows: opened, accent: palette[1], icon: <CallReceivedRounded />,
      subtitle: delta(opened.length, comparison.opened), info: "Atendimentos públicos pela data de criação." },
    { title: "Resolvidos", rows: resolved, accent: palette[0], icon: <CheckCircleOutlined />,
      subtitle: delta(resolved.length, comparison.resolved), info: "Soluções registradas no período, inclusive de chamados antigos." },
    { title: "Pendentes do período", rows: pendingOpened, accent: palette[2], icon: <PendingActionsOutlined />,
      subtitle: "Das entradas selecionadas", info: "Abertos no período que permanecem ativos na última consulta." },
    { title: "Backlog atual", rows: backlog, accent: palette[3], icon: <LayersOutlined />,
      subtitle: number(stopped.length) + " parados · todas as datas", info: "Todos os chamados públicos ativos, inclusive de períodos anteriores." },
  ];
  const reasons = [
    { title: "Urgência crítica", rows: attention.critical, color: palette[5] },
    { title: "Prazo vencido · SLA ativo", rows: attention.overdue, color: palette[2] },
    { title: "Sem responsável", rows: attention.unassigned, color: palette[3] },
    { title: "Parados", rows: attention.stopped, color: palette[1] },
  ];
  return <Stack spacing={2}>
    <KpiGrid sx={{ gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, minmax(0,1fr))" } }}>
      {cards.map(({ title, rows, ...props }) => <KpiCard key={title} {...props} title={title} density={presenting ? "default" : "compact"}
        appearance="neutral" value={presenting ? <Box component="span" sx={{ fontSize: "clamp(2rem, 3vw, 3rem)" }}>{number(rows.length)}</Box> : number(rows.length)} onClick={() => inspect(title, rows)}
        metadata={{ source: "Movidesk", periodRule: rows === backlog ? "Posição atual" : "Período selecionado" }} />)}
    </KpiGrid>
    <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0,1fr)", lg: "minmax(0,1.55fr) minmax(350px,1fr)" } }}>
      <Movement results={results} inspect={inspect} />
      <Panel id="team-results-actions" title="Pontos de atenção" accent={palette[2]}
        subtitle="Backlog atual · um chamado pode ter vários motivos"
        info="Considera os ativos sem cancelamento. Prazo vencido exige data válida e SLA explicitamente em curso. A lista completa elimina repetições.">
        {reasons.map(({ title, rows, color }) => <Button key={title} fullWidth disabled={!rows.length} onClick={() => inspect(title, rows)}
          sx={{ color: "text.primary", justifyContent: "start", py: 1.1, px: 1, gap: 1, borderBottom: 1, borderColor: "divider", borderRadius: 0 }}>
          <Box sx={{ width: 8, height: 8, bgcolor: rows.length ? color : "divider", borderRadius: "50%" }} />
          {title}<Box sx={{ ml: "auto", fontWeight: 850 }}>{number(rows.length)}</Box><ChevronRightRounded fontSize="small" />
        </Button>)}
        <Button sx={{ mt: 1 }} disabled={!attention.unique.length} onClick={() => inspect("Pontos de atenção", attention.unique)}>
          {attention.unique.length ? "Ver chamados únicos (" + number(attention.unique.length) + ")" : "Sem alertas nestes critérios"}
        </Button>
      </Panel>
    </Box>
  </Stack>;
}

import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import { CallReceivedRounded, CheckCircleOutlined, PendingActionsOutlined, LayersOutlined, ChevronRightRounded } from "@mui/icons-material";
import { KpiCard } from "../../components/KpiCard";
import { KpiGrid } from "../../components/KpiGrid";
import { SelectableLines } from "../../components/ExecutiveChartControls";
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
    if (!bucket) return;
    const entries = metric === "abertos";
    const rows = (entries ? opened : resolved).filter(t => withinTeamPeriod(entries ? t.createdDate : t.resolvedDate, bucket.start, bucket.end));
    inspect((entries ? "Abertos" : "Resolvidos") + " · " + interval(bucket.start, bucket.end), rows);
  };
  const max = Math.max(1, ...chart.map(b => Math.max(b.abertos, b.resolvidos)));
  const gap = opened.length - resolved.length;
  return <Panel id="team-results-trend" title="Entradas e resoluções" accent={palette[1]}
    subtitle={grain === "month" ? "Por mês" : grain === "week" ? "Por intervalo de até 7 dias" : "Por dia de ocorrência"}
    info="A resolução conta na data em que ocorreu, inclusive para chamados antigos. A diferença entre os volumes não mede a variação do backlog.">
    {chart.length > 7 ? <SelectableLines embedded title="" description="" series={[...series]} onInspect={show}
      data={chart.map(b => ({ month: b.date, label: b.label, abertos: b.abertos, resolvidos: b.resolvidos }))} /> :
      <Box sx={{ pt: 1 }}>
        <Stack direction="row" sx={{ gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
          {series.map(s => <Stack direction="row" key={s.key} sx={{ gap: .75, alignItems: "center", typography: "body2" }}>
            <Box sx={{ bgcolor: s.color, width: 10, height: 10, borderRadius: "50%" }} />{s.name}
          </Stack>)}
          <Chip size="small" variant="outlined" label={gap ? number(Math.abs(gap)) + (gap > 0 ? " a mais em entradas" : " a mais em resoluções") : "Volumes iguais"} />
        </Stack>
        <Box sx={{ overflowX: "auto" }}>
          <Box sx={{ minWidth: chart.length * 53, display: "flex", pt: 2, justifyContent: "space-around",
            background: "repeating-linear-gradient(to top, transparent 0 39px, color-mix(in srgb, currentColor 8%, transparent) 39px 40px)" }}>
            {chart.map(b => <Box key={b.date} sx={{ textAlign: "center", minWidth: 0 }}>
              <Stack direction="row" sx={{ height: "clamp(155px, 22vh, 260px)", alignItems: "end", justifyContent: "center" }}>
                {series.map(s => <Box key={s.key} component="button" disabled={!b[s.key]}
                  aria-label={s.name + " em " + b.label + " · " + b[s.key]} onClick={() => show(b.date, s.key)}
                  sx={{ p: 0, border: 0, width: 26, bgcolor: "transparent", color: "text.primary", typography: "caption", fontWeight: 800,
                    cursor: "pointer", "&:hover": { bgcolor: "action.hover" }, "&:disabled": { cursor: "default", color: "text.secondary" } }}>
                  {b[s.key]}<Box sx={{ mx: "auto", width: 17, height: "max(2px, calc(clamp(122px, 18vh, 225px) * " + (b[s.key] / max) + "))",
                    bgcolor: b[s.key] ? s.color : "divider", borderRadius: "5px 5px 0 0" }} />
                </Box>)}
              </Stack>
              <Typography variant="caption" sx={{ display: "block", pt: .5 }}>{b.label}</Typography>
            </Box>)}
          </Box>
        </Box>
      </Box>}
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

import { Box, Button, Chip, Paper, Stack, Typography, useTheme } from "@mui/material";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SectionInfo } from "../../components/SectionInfo";
import { implementationSeries, short, type selectPortfolio } from "./portfolio";

type Props = {
  view: ReturnType<typeof selectPortfolio>; from: string; to: string;
  onClient: (client: string) => void;
};
type Metric = "opened" | "solved" | "corrections" | "completed" | "adaptations" | "improvements" | "unclassified" | "sla";
type Series = [Metric, string, string];

export function ResultCharts({ view, from, to, onClient }: Props) {
  const theme = useTheme();
  const { daily, points, undated } = implementationSeries(from, to, view);
  const dark = theme.palette.mode === "dark";
  const blue = dark ? "#73b9ff" : "#145fb9";
  const green = dark ? "#46d7a1" : "#087657";
  const violet = dark ? "#b5a2ff" : "#7051c8";
  const amber = dark ? "#f6b966" : "#a95b00";
  const axis = { fill: theme.palette.text.secondary, fontSize: 11 };
  const total = (key: Metric) => points.reduce((sum, p) => sum + (p[key] ?? 0), 0);
  const frame = { minWidth: 0, p: { xs: 1.5, md: 2.25 }, borderRadius: "var(--hub-radius-lg)", boxShadow: "none" };
  function panel(title: string, note: string, series: Series[], bars = false) {
    const percent = series[0][0] === "sla";
    const empty = !points.some(p => percent ? p.measured > 0 : series.some(([key]) => !!p[key]));
    const Chart = bars ? BarChart : LineChart;
    return <Paper variant="outlined" sx={frame}>
      <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>{title}</Typography>
      <Typography variant="body2" color="text.secondary">{note}</Typography>
      <Stack direction="row" spacing={1.75} sx={{ flexWrap: "wrap", rowGap: .6, my: 1.5 }}>
        {series.map(([key, label, color]) => <Box key={key} sx={{ display: "flex", alignItems: "center", gap: .75 }}>
          <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: color }} />
          <Typography variant="caption" sx={{ fontWeight: 700 }}>{label} · {percent
            ? points.reduce((sum, p) => sum + p.measured, 0) + " medições" : total(key)}</Typography>
        </Box>)}
      </Stack>
      {empty ? <Box sx={{ minHeight: 150, display: "grid", placeItems: "center" }}>
        <Typography variant="body2" color="text.secondary">{percent ? "Sem medições de SLA no período." : "Sem movimentações no período."}</Typography>
      </Box> : <Box role="group" aria-label={title} sx={{ minWidth: 0, height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={theme.palette.divider} strokeDasharray="3 4" />
            <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} minTickGap={16} tickMargin={8} />
            <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} width={percent ? 46 : 35}
              domain={percent ? [0,100] : [0,"auto"]} unit={percent ? "%" : undefined} />
            <Tooltip contentStyle={{ backgroundColor: theme.palette.background.paper, border: "1px solid " + theme.palette.divider, borderRadius: 10 }}
              cursor={{ stroke: theme.palette.divider, fill: theme.palette.action.hover }} />
            {series.map(([key, label, color]) => bars ?
              <Bar key={key} dataKey={key} name={label} fill={color} maxBarSize={30} radius={[4,4,0,0]} isAnimationActive={false} /> :
              <Line key={key} dataKey={key} name={label} unit={percent ? "%" : undefined} stroke={color} strokeWidth={2.5}
                connectNulls={false} dot={{ r: percent || points.length < 15 ? 3 : 1.5 }} activeDot={{ r: 5 }} isAnimationActive={false} />)}
          </Chart>
        </ResponsiveContainer>
      </Box>}
    </Paper>;
  }
  const projects = view.summaries.filter(s => s.rows.length).sort((a,b) => b.rows.length - a.rows.length);
  return <>
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
      <Chip label={daily ? "Evolução diária" : "Evolução mensal"} size="small" />
      <SectionInfo title="Até 45 dias, os gráficos mostram cada dia. Para comparar meses, amplie o período." />
    </Stack>
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 440px), 1fr))", gap: 2 }}>
      {daily && panel("Fluxo diário de atendimentos", "Abertura e solução pela data de cada evento no Movidesk.",
        [["opened","Abertos",blue],["solved","Resolvidos",green]])}
      {panel("Correções no Azure", "Tarefas únicas pela criação e pela conclusão registrada." + (undated ? ` Sem data de conclusão no recorte · ${undated}.` : ""),
        [["corrections","Criadas",violet],["completed","Concluídas",green]], true)}
      {panel("Adequações e melhorias", "Novas solicitações por natureza, inclusive as que ainda não têm tarefa.",
        [["adaptations","Adequações",amber],["improvements","Melhorias",blue],["unclassified","A classificar",violet]], true)}
      {panel("SLA de solução", "Percentual no prazo entre os resolvidos com medição. Lacunas indicam ausência de dados.",
        [["sla","No prazo",green]])}
    </Box>
    <Paper variant="outlined" sx={frame}>
      <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>Pendências atuais por cliente</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {view.backlog.length ? "Inclui chamados abertos antes do período. Selecione o cliente para investigar." : "Nenhum atendimento em aberto."}
      </Typography>
      {projects.map(({ p, rows }) => <Button key={p.client} onClick={() => onClient(p.client)}
        sx={{ width: "100%", display: "grid", gridTemplateColumns: { xs: "1fr auto", sm: "minmax(115px, 25%) 1fr auto" }, alignItems: "center", gap: 1.5, py: 1, textAlign: "left" }}>
        <Typography noWrap variant="body2" sx={{ fontWeight: 700 }}>{short(p.client)}</Typography>
        <Box sx={{ bgcolor: "action.hover", borderRadius: 4, display: { xs:"none", sm:"block" } }}>
          <Box sx={{ width: `${100 * rows.length / projects[0].rows.length}%`, height: 9, borderRadius: 4, bgcolor: blue }} />
        </Box>
        <Typography variant="body2" color="text.primary">{rows.length} em aberto · {rows.filter(t => t.overdue).length} vencidos</Typography>
      </Button>)}
    </Paper>
  </>;
}

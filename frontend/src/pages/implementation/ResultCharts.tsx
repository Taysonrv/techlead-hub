import { CardBase, CardPeriodHeader, DonutAnalysisCard } from "../../components/DashboardCards";
import { chartPalette, semanticChartColors } from "../../theme/chartPalette";
import { MonthlyResults } from "./MonthlyResults";
import { Box, Button, Chip, Paper, Stack, Typography, useTheme } from "@mui/material";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SectionInfo } from "../../components/SectionInfo";
import { type Explore, formatDate, backlogLabel,categoryOf,implementationSeries, short,type months, type selectPortfolio } from "./portfolio";

type Props = {
  view: ReturnType<typeof selectPortfolio>; from: string; to: string;
  rows:ReturnType<typeof months>; earlier:boolean;
  explore: Explore;
};
type Metric = "opened" | "solved" | "corrections" | "completed" | "adaptations" | "improvements" | "unclassified" | "sla";
type Series = [Metric, string, string];

export function ResultCharts({ view, from, to, rows,earlier,explore }: Props) {
  const theme = useTheme();
  const seriesData=implementationSeries(from,to,view);
  const {daily,points,undated,sets,records}=seriesData;
  const counts=new Map<string,number>();
  for(const t of view.opened)counts.set(categoryOf(t),(counts.get(categoryOf(t))??0)+1);
  const categories=[...counts].map(([label,total])=>({label,total})).sort((a,b)=>b.total-a.total);
  const states=["Novos","Em atendimento","Parados","Outros"].map(label=>({
    label,total:view.backlog.filter(t=>backlogLabel(t)===label).length,
  })).filter(r=>r.label!=="Outros" || r.total>0);
  const grid={display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:{xs:1.5,md:2.5},
    "@container (min-width: 940px)":{gridTemplateColumns:"repeat(2,minmax(0,1fr))"}};
  const dark = theme.palette.mode === "dark";
  const blue = dark ? "#73b9ff" : "#145fb9";
  const green = dark ? "#46d7a1" : "#087657";
  const violet = dark ? "#b5a2ff" : "#7051c8";
  const amber = dark ? "#f6b966" : "#a95b00";
  const axis = { fill: theme.palette.text.secondary, fontSize: 11 };
  const sparse = points.filter(p=>p.measured).length <= 3;
  const breakdown = [
    ["No prazo", sets.within, green],
    ["Fora do prazo", sets.measured.filter(t=>t.sla==="outside"), amber],
    ["Sem medição", sets.solved.filter(t=>t.sla!=="excluded" && t.sla!=="within" && t.sla!=="outside"), blue],
    ["Fora da regra", sets.solved.filter(t=>t.sla==="excluded"), violet],
  ] as const;
  const dateLabel = (key: string) => key.length === 10 ? formatDate(key) : key.split("-").reverse().join("/");
  function showPoint(index: number) {
    const point = points[index];
    if (point?.measured) explore("SLA de solução · " + dateLabel(point.key), records("measured", point.key));
  }
  const frame = { minWidth: 0, p: { xs: 1.5, md: 2.25 }, borderRadius: "var(--hub-radius-lg)", boxShadow: "none" };
  function panel(title: string, note: string, series: Series[], bars = false) {
    const percent = series[0][0] === "sla";
    const empty = !points.some(p => percent ? p.measured > 0 : series.some(([key]) => !!p[key]));
    const Chart = bars ? BarChart : LineChart;
    return <CardBase>
      <CardPeriodHeader title={title} subtitle={note}/>
      <Stack direction="row" sx={{ flexWrap:"wrap", justifyContent:"center", gap:.5, my:1 }}>
        {percent ? breakdown.map(([label, items, color]) =>
          <Button key={label} size="small" disabled={!items.length} onClick={()=>explore(label, items)}
            sx={{color:"text.primary", fontSize:12, gap:.65}}>
            <Box component="span" sx={{width:9,height:9,borderRadius:"50%",bgcolor:color}}/>{label} · {items.length}
          </Button>) : series.map(([key,label,color]) => key !== "sla" &&
          <Button key={key} size="small" disabled={!sets[key].length} onClick={()=>explore(title+" · "+label, sets[key])}
            sx={{color:"text.primary", fontSize:12, gap:.65}}>
            <Box component="span" sx={{width:9,height:9,borderRadius:"50%",bgcolor:color}}/>{label} · {sets[key].length}
          </Button>)}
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
              <Bar key={key} dataKey={key} name={label} fill={color} cursor="pointer" onClick={(_,index)=>{
                const point = points[index];
                if (key !== "sla" && point?.[key]) explore(title+" · "+label+" · "+dateLabel(point.key), records(key,point.key));
              }} maxBarSize={30} radius={[4,4,0,0]} isAnimationActive={false} /> :
              <Line key={key} dataKey={key} name={label} unit={percent ? "%" : undefined} stroke={color} strokeWidth={2.5}
                connectNulls={false} activeDot={false}
                dot={({cx, cy, index}: {cx?:number; cy?:number; index:number}) => {
                  const pt = points[index];
                  if (!pt?.measured || cx == null || cy == null) return <g key={index}/>;
                  return <g key={index} role="button" tabIndex={0} cursor="pointer"
                    aria-label={dateLabel(pt.key)+" · "+pt.within+" de "+pt.measured+" no prazo"}
                    onClick={()=>showPoint(index)} onKeyDown={e=>{
                      if (e.key==="Enter" || e.key===" ") { e.preventDefault(); showPoint(index); }
                    }}>
                    {sparse && !points[index-1]?.measured && !points[index+1]?.measured &&
                      <text x={cx} y={cy + (pt.sla!>85 ? 21 : -12)} fontSize={12} fontWeight={700} fill={color}
                        textAnchor={index===0?"start":index===points.length-1?"end":"middle"}>{pt.sla?.toLocaleString("pt-BR")}%</text>}
                    <circle cx={cx} cy={cy} r={10} fill="transparent" />
                    <circle cx={cx} cy={cy} r={4} fill={color} stroke={theme.palette.background.paper}/>
                  </g>;
                }} isAnimationActive={false} />)}
          </Chart>
        </ResponsiveContainer>
      </Box>}
      {percent && <Typography variant="caption" color="text.secondary" sx={{display:"block",textAlign:"center",mt:1}}>
        Lacunas indicam ausência de medição. Adequação, Solicitação e Solicitação de serviço ficam fora do SLA.
      </Typography>}
    </CardBase>;
  }
  const projects = view.summaries.filter(s => s.rows.length).sort((a,b) => b.rows.length - a.rows.length);
  return <>
    <Typography variant="h6" sx={{fontWeight:850,letterSpacing:"-.025em"}}>Análise do período</Typography>
    <Box sx={grid}>
      <DonutAnalysisCard key={JSON.stringify(categories)} title="Tickets por Categoria" subtitle="Aberturas no período" data={categories} colors={chartPalette} inspectLegend onItemClick={label=>explore(label,sets.opened.filter(t=>categoryOf(t)===label))}/>
      <DonutAnalysisCard key={"status"+JSON.stringify(states)} title="Status do Backlog do Período"
        subtitle={earlier?"Inclui pendências anteriores":"Tickets abertos no período que permanecem ativos"}
        data={states} colors={[semanticChartColors.normal,semanticChartColors.positive,semanticChartColors.stopped,blue]} inspectLegend onItemClick={label=>explore(label,view.backlog.filter(t=>backlogLabel(t)===label))}/>
    </Box>
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
      <Chip label={daily ? "Evolução diária" : "Evolução mensal"} size="small" />
      <SectionInfo title="Até 45 dias, os gráficos mostram cada dia. Para comparar meses, amplie o período." />
    </Stack>
    <Box sx={grid}>
      <MonthlyResults series={seriesData} rows={rows} from={from} to={to} explore={explore}/>
      {panel("SLA de solução", `${sets.measured.length} de ${sets.solved.length} soluções com medição. O percentual considera apenas as medições.`,
        [["sla","No prazo",green]])}
      {panel("Correções no Azure", "Tarefas únicas pela criação e pela conclusão registrada." + (undated ? ` Sem data de conclusão no recorte · ${undated}.` : ""),
        [["corrections","Criadas",violet],["completed","Concluídas",green]], true)}
      {panel("Adequações e melhorias", "Aberturas no período, com ou sem tarefa. A classificar indica natureza indefinida.",
        [["adaptations","Adequações",amber],["improvements","Melhorias",blue],["unclassified","A classificar",violet]], true)}
    </Box>
    <Paper variant="outlined" sx={frame}>
      <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>Pendências atuais por cliente</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {view.backlog.length ? (earlier?"Inclui chamados anteriores. ":"Aberturas do período. ")+"Selecione o cliente para investigar." : "Nenhum atendimento em aberto."}
      </Typography>
      {projects.map(({ p, rows }) => <Button key={p.client} onClick={() => explore("Pendências · "+short(p.client),rows)}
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

import { useState, type ReactNode } from "react";
import { Box, Button, ButtonBase, Chip, LinearProgress, Paper, Stack, Typography, useTheme } from "@mui/material";
import { ChevronRightRounded, ExpandLessRounded, ExpandMoreRounded } from "@mui/icons-material";
import { alpha } from "@mui/material/styles";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "../../components/KpiCard";
import { KpiGrid } from "../../components/KpiGrid";
import { qualityDate, qualityGroups, qualityMetrics, qualityNumber } from "./qualityMetrics";
import type { QualityTrendPoint } from "./qualityTypes";

type CountedMetric = (typeof qualityMetrics)[number] & { count: number; critical: boolean };
type OpenIssues = (keys: string[]) => void;

export function QualityPanel({ title, subtitle, action, children }: {
  title: string; subtitle?: string; action?: ReactNode; children?: ReactNode;
}) {
  return <Paper component="section" elevation={0} variant="outlined" sx={{
    minWidth: 0, height: "100%", background: theme => theme.palette.mode === "dark" ? "#111b2b" : "#fff",
    borderRadius: "var(--hub-radius-lg)", px: { xs: 1.5, md: 2.25 }, py: { xs: 1.5, md: 1.9 },
    "&::after": { display: "none" },
  }}>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1}
      sx={{ justifyContent: "space-between", alignItems: { sm: "flex-start" }, mb: children ? 1.6 : 0 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.35 }}>{title}</Typography>
        {subtitle && <Typography variant="body2" color="text.secondary" sx={{ mt: .35 }}>{subtitle}</Typography>}
      </Box>
      {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
    </Stack>
    {children}
  </Paper>;
}

export function QualityOverview({ summary, criticalIssues, openIssues }: {
  summary: Record<string, number>; criticalIssues: string[]; openIssues: OpenIssues;
}) {
  const [expanded, setExpanded] = useState(false);
  const dark = useTheme().palette.mode === "dark";
  const mode = dark ? "dark" : "light";
  const criticalColor = dark ? "#f29aa7" : "#a63b50";
  const rows: CountedMetric[] = qualityMetrics.map(metric => ({
    ...metric, count: summary[metric.key] ?? 0, critical: criticalIssues.includes(metric.key),
  }));
  const byVolume = rows.filter(row => row.count > 0).sort((a, b) => b.count - a.count);
  const priority = [...byVolume].sort((a, b) => Number(b.critical) - Number(a.critical) || b.count - a.count);
  const cards = expanded ? rows : priority.slice(0, 8);
  const desktopColumns = cards.length ? Math.ceil(cards.length / Math.ceil(cards.length / 4)) : 1;
  const lastRowSize = cards.length % desktopColumns;
  const peak = byVolume[0]?.count || 1;
  const total = byVolume.reduce((sum, row) => sum + row.count, 0);
  const groups = Object.entries(qualityGroups).map(([key, group]) => {
    const matches = rows.filter(row => row.group === key);
    const total = matches.reduce((sum, row) => sum + row.count, 0);
    const critical = matches.reduce((sum, row) => sum + (row.critical ? row.count : 0), 0);
    return { ...group, total, critical, keys: matches.map(row => row.key) };
  }).sort((a, b) => b.critical - a.critical || b.total - a.total);

  return <>
    <QualityPanel title="O que atacar primeiro" subtitle="Ocorrências críticas primeiro. Dentro da mesma prioridade, aparece o maior volume.">
      {priority.length ? <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 1 }}>
        {priority.slice(0, 4).map(row => <ButtonBase key={row.key} onClick={() => openIssues([row.key])}
          sx={{ ...rowButtonSx, border: "1px solid", borderColor: "divider", p: 1.15, justifyContent: "flex-start", gap: 1 }}>
          <Box sx={{ width: 3, minHeight: 34, flexShrink: 0, borderRadius: 2, bgcolor: row.critical ? criticalColor : qualityGroups[row.group][mode] }} />
          <Box sx={{ minWidth: 0, flex: 1, textAlign: "left" }}>
            <Typography variant="body2" sx={{ fontWeight: 800 }}>{row.label}</Typography>
            <Typography variant="caption" color="text.secondary">{row.critical ? "Crítica · " : ""}{qualityGroups[row.group].label}</Typography>
          </Box>
          <Typography variant="body2" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{qualityNumber.format(row.count)}</Typography>
          <ChevronRightRounded sx={{ color: "text.secondary", fontSize: 19 }} />
        </ButtonBase>)}
      </Box> : <Typography variant="body2" color="text.secondary">Nenhuma pendência no recorte.</Typography>}
    </QualityPanel>

    <QualityPanel title="Fila prioritária" subtitle="Consulte os registros e as evidências em cada card."
      action={<Button color="info" variant="text" size="small" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}
        endIcon={expanded ? <ExpandLessRounded /> : <ExpandMoreRounded />}>
        {expanded ? "Mostrar fila prioritária" : `Ver todas as ${rows.length} verificações`}
      </Button>}>
      {cards.length ? <KpiGrid sx={{
        gap: 1.25,
        gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(12, minmax(0, 1fr))" },
        "& > *": { gridColumn: { lg: `span ${12 / desktopColumns}` } },
        ...(lastRowSize ? {
          [`& > :nth-last-child(-n+${lastRowSize})`]: { gridColumn: { lg: `span ${12 / lastRowSize}` } },
        } : {}),
      }}>
        {cards.map(row => <KpiCard
          key={row.key} title={row.label} value={qualityNumber.format(row.count)}
          subtitle={row.critical ? `Crítica · ${qualityGroups[row.group].label}` : qualityGroups[row.group].label}
          info={row.rule} appearance="neutral" density="compact"
          accent={row.critical ? criticalColor : qualityGroups[row.group][mode]}
          onClick={() => openIssues([row.key])}
        />)}
      </KpiGrid> : <Typography variant="body2" color="text.secondary">A fila está em dia para os filtros atuais.</Typography>}
    </QualityPanel>

    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1.2fr) minmax(0, 1fr)" }, gap: { xs: 1.5, md: 2 } }}>
      <QualityPanel title="Mapa das pendências" subtitle="Volume por verificação. Um registro pode aparecer em mais de uma linha."
        action={<Chip size="small" variant="outlined" label={`${qualityNumber.format(total)} ${total === 1 ? "ocorrência" : "ocorrências"}`} />}>
        {byVolume.length ? <Stack component="ul" spacing={.25} sx={{ listStyle: "none", m: 0, p: .3, maxHeight: 356, overflowY: "auto" }}>
          {byVolume.map(row => <Box component="li" key={row.key}>
            <ButtonBase onClick={() => openIssues([row.key])} sx={{ ...rowButtonSx, width: "100%", p: .75, gap: 1 }}>
              <Stack spacing={.6} sx={{ flex: 1, minWidth: 0, alignItems: "stretch", textAlign: "left" }}>
                <Stack direction="row" sx={{ justifyContent: "space-between", gap: .8, alignItems: "baseline" }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{row.label}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{qualityNumber.format(row.count)}</Typography>
                </Stack>
                <LinearProgress variant="determinate" value={row.count / peak * 100} aria-label={`Volume de ${row.label}`}
                  sx={barSx(row.critical ? criticalColor : qualityGroups[row.group][mode])} />
              </Stack>
              <ChevronRightRounded sx={{ color: "text.secondary", fontSize: 18 }} />
            </ButtonBase>
          </Box>)}
        </Stack> : <Typography variant="body2" color="text.secondary">Nenhuma verificação com ocorrências neste recorte.</Typography>}
      </QualityPanel>

      <QualityPanel title="Prioridades por grupo" subtitle="Abra um grupo para consultar sua lista consolidada de registros.">
        <Stack spacing={.25}>
          {groups.map(group => <ButtonBase key={group.label} onClick={() => openIssues(group.keys)}
            sx={{ ...rowButtonSx, width: "100%", gap: 1.1, p: .85, justifyContent: "flex-start", textAlign: "left" }}>
            <Box sx={{ height: 9, width: 9, bgcolor: group[mode], borderRadius: "50%", flex: "0 0 auto" }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 750 }}>{group.label}</Typography>
              {group.critical > 0 && <Typography variant="caption" sx={{ color: criticalColor }}>{qualityNumber.format(group.critical)} {group.critical === 1 ? "crítica" : "críticas"}</Typography>}
            </Box>
            <Typography variant="body2" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{qualityNumber.format(group.total)}</Typography>
            <ChevronRightRounded sx={{ color: "text.secondary", fontSize: 18 }} />
          </ButtonBase>)}
        </Stack>
      </QualityPanel>
    </Box>
  </>;
}

const rowButtonSx = {
  minHeight: 44, borderRadius: 1.5, color: "text.primary",
  "&:hover": { bgcolor: "action.hover" },
  "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "info.main" },
} as const;

function barSx(color: string) {
  return { height: 5, borderRadius: 5, bgcolor: alpha(color, .14), "& .MuiLinearProgress-bar": { bgcolor: color, borderRadius: 5 } };
}

const chartNames = { total: "Ocorrências", critical: "Críticas" };

export function QualityTrend({ points, searching }: { points: QualityTrendPoint[]; searching: boolean }) {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const colors = { total: dark ? "#94baff" : "#3b62b4", critical: dark ? "#f29aa7" : "#a63b50" };
  const latest = points.at(-1);
  const initial = points.at(0);
  const diff = latest && initial ? latest.total - initial.total : 0;
  const chartData = points.map(point => ({ ...point, time: Date.parse(point.date) }));
  const timeLabel = (value: number) => qualityDate(new Date(value).toISOString());
  return <QualityPanel title="Tendência das pendências operacionais"
    subtitle="Registros diários da carteira, com os filtros de cliente, analista e tipo."
    action={latest && <Chip size="small" variant="outlined" label={`${points.length} ${points.length === 1 ? "dia registrado" : "dias registrados"}`} />}>
    {searching ? <Typography variant="body2" color="text.secondary">Limpe a busca por texto para consultar o histórico do recorte.</Typography>
      : latest ? <>
        <Stack direction="row" useFlexGap spacing={{ xs: 2, sm: 3 }} sx={{ flexWrap: "wrap", alignItems: "center", mb: points.length > 1 ? 1 : 0 }}>
          {(Object.keys(chartNames) as Array<keyof typeof chartNames>).map(key => <Box key={key}>
            <Typography variant="caption" color="text.secondary">{chartNames[key]}</Typography>
            <Typography sx={{ color: colors[key], fontSize: "1.6rem", lineHeight: 1.15, fontWeight: 850 }}>
              {qualityNumber.format(latest[key])}
            </Typography>
          </Box>)}
          <Box sx={{ pl: 2, borderLeft: "1px solid", borderColor: "divider" }}>
            <Typography variant="caption" color="text.secondary">Registro de {qualityDate(latest.date)}</Typography>
            <Typography variant="body2" sx={{ fontWeight: 650 }}>
              {points.length === 1 ? "A comparação começa com dois dias registrados."
                : diff === 0 ? "Mesmo volume do primeiro dia do recorte"
                  : `${diff > 0 ? "+" : "−"}${qualityNumber.format(Math.abs(diff))} desde ${qualityDate(initial!.date)}`}
            </Typography>
          </Box>
        </Stack>
        {points.length > 1 && <Box role="img" aria-label="Gráfico de ocorrências totais e críticas por dia"
          sx={{ minWidth: 0, width: "100%", height: { xs: 216, md: 254 }, mt: 1.25 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 14, bottom: 4, left: 1 }}>
              <CartesianGrid vertical={false} stroke={theme.palette.divider} strokeDasharray="3 4" />
              <XAxis dataKey="time" type="number" scale="time" domain={["dataMin", "dataMax"]}
                ticks={chartData.map(point => point.time)} tickFormatter={value => timeLabel(value).slice(0, 5)} tickMargin={9}
                minTickGap={22} axisLine={false} tickLine={false} tick={{ fill: theme.palette.text.secondary, fontSize: 12 }} />
              <YAxis allowDecimals={false} width={42} axisLine={false} tickLine={false}
                domain={[0, max => Math.max(1, max)]} tick={{ fill: theme.palette.text.secondary, fontSize: 12 }} />
              <Tooltip labelFormatter={value => timeLabel(Number(value))}
                contentStyle={{ background: dark ? "#172337" : "#fff", color: theme.palette.text.primary, borderColor: theme.palette.divider, borderRadius: 10 }} />
              <Line dataKey="total" name={chartNames.total} stroke={colors.total} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
              <Line dataKey="critical" name={chartNames.critical} stroke={colors.critical} strokeWidth={2.5} strokeDasharray="5 3" dot={{ r: 3 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Box>}
      </> : <Typography variant="body2" color="text.secondary">Ainda não há registros diários disponíveis para consulta.</Typography>}
  </QualityPanel>;
}

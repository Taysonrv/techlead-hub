import { useState, type ReactNode } from "react";
import { Box, Button, ButtonBase, Stack, Typography } from "@mui/material";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { AnalyticalLinePlot, type PlotRow, type PlotSeries } from "./AnalyticalLinePlot";
import { ExecutiveSection } from "./ExecutiveSection";
import { FavoriteAction } from "./FavoriteAction";
import { SectionInfo } from "./SectionInfo";

export function ResultPanel({ id, title, subtitle, info, children, icon, accent = "var(--hub-green)" }: {
  id: string; title: string; subtitle: string; info: string; children: ReactNode; icon?: ReactNode; accent?: string;
}) {
  return <Box id={id} sx={{ width: "100%", minWidth: 0, scrollMarginTop: 92, alignSelf: "start", "& > .MuiCard-root": { height: "auto" } }}>
    <ExecutiveSection icon={icon} title={title} subtitle={subtitle} accent={accent} appearance="neutral" compact
      action={<Stack direction="row" sx={{ alignItems: "center" }}>
        <SectionInfo title={info} /><FavoriteAction title={title} targetId={id} />
      </Stack>}>
      {children}
    </ExecutiveSection>
  </Box>;
}

const number = new Intl.NumberFormat("pt-BR");
const share = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const row = { display: "flex", alignItems: "center", gap: 1, minWidth: 0 };
const interactive = { borderRadius: 1, "&:hover": { bgcolor: "action.hover" },
  "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" } };
const track = { height: 9, borderRadius: 6, bgcolor: "var(--hub-card-track)", overflow: "hidden" };

function useLegend<T extends PlotSeries>(items: readonly T[]) {
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = items.filter(item => !hidden.includes(item.key));
  const filtered = visible.length !== items.length;
  function legend(item: T, total?: number) {
    const active = !hidden.includes(item.key);
    return <ButtonBase key={item.key} aria-pressed={active} title={(active ? "Ocultar " : "Exibir ") + item.name}
      onClick={() => setHidden(keys => keys.includes(item.key) ? keys.filter(key => key !== item.key) : [...keys, item.key])}
      sx={{ ...row, ...interactive, px: .75, py: .75, minHeight: 36, textAlign: "left", justifyContent: "start",
        typography: "body2", fontWeight: 650, color: active ? "text.primary" : "text.secondary",
        ...(total != null && { border: 1, borderColor: active ? "color-mix(in srgb, " + item.color + " 32%, transparent)" : "divider",
          bgcolor: active ? "color-mix(in srgb, " + item.color + " 8%, transparent)" : "transparent", px: 1.25 }) }}>
      <Box component="span" sx={{ width: 10, height: 10, borderRadius: "50%", flexShrink: 0, bgcolor: active ? item.color : "action.disabled" }} />
      <Box component="span" sx={{ overflowWrap: "anywhere", textDecoration: active ? "none" : undefined }}>{item.name}</Box>
      {total != null && <strong>{number.format(total)}</strong>}
    </ButtonBase>;
  }
  const reset = <Button size="small" sx={{ color: "var(--hub-action-text)", displayPrint: "none" }}
    onClick={() => setHidden(filtered ? [] : items.map(item => item.key))}>
    {filtered ? "Mostrar todos" : "Ocultar todos"}
  </Button>;
  return { visible, filtered, legend, reset };
}

export function ResultTrend({ data, series, onInspect, summary, columns = false }: {
  data: PlotRow[]; series: PlotSeries[]; onInspect: (key: string, metric: string) => void; columns?: boolean; summary?: string;
}) {
  const { visible, filtered, legend, reset } = useLegend(series);
  const max = Math.max(1, ...visible.flatMap(s => data.map(d => Number(d[s.key]))));
  if (!data.length) return <Typography color="text.secondary">Sem registros neste período.</Typography>;
  return <Stack spacing={1.5}>
    <Box sx={{ ...row, flexWrap: "wrap" }}>
      {series.map(s => legend(s, data.reduce((sum, d) => sum + Number(d[s.key]), 0)))}
      {summary && !filtered && <Typography variant="caption" color="text.secondary">{summary}</Typography>}
      <Box sx={{ ml: "auto" }}>{reset}</Box>
    </Box>
    {columns && visible.length ? <Box sx={{ overflowX: "auto" }}>
      <Box sx={{ minWidth: data.length * 58, display: "flex", justifyContent: "space-around",
        background: "repeating-linear-gradient(to top, transparent 0 39px, color-mix(in srgb, currentColor 8%, transparent) 39px 40px)" }}>
        {data.map(d => <Box key={d.key} sx={{ textAlign: "center" }}>
          <Stack direction="row" sx={{ height: 200, alignItems: "end", justifyContent: "center" }}>
            {visible.map(s => {
              const value = Number(d[s.key]);
              return <ButtonBase key={s.key} disabled={!value} aria-label={s.name + " em " + d.label + " · " + value}
                onClick={() => onInspect(d.key, s.key)}
                sx={{ ...interactive, flexDirection: "column", minWidth: 27, typography: "caption", fontWeight: 800 }}>
                {value}<Box sx={{ width: 19, height: Math.max(2, 165 * value / max), mt: .5,
                  bgcolor: value ? s.color : "divider", borderRadius: "5px 5px 0 0" }} />
              </ButtonBase>;
            })}
          </Stack>
          <Typography variant="caption">{d.label}</Typography>
        </Box>)}
      </Box>
    </Box> : <AnalyticalLinePlot data={data} series={visible} onInspect={onInspect} inspectNearest />}
    <Typography variant="caption" color="text.secondary" sx={{ displayPrint: "none" }}>Filtre pela legenda ou selecione uma medição para ver os registros.</Typography>
  </Stack>;
}

export type ResultPart = PlotSeries & { value: number };
type DistributionProps = {
  parts: ResultPart[];
  onInspect: (keys: string[]) => void;
  mode: "bars" | "donut" | "ratio";
  unit?: string;
};

export function ResultDistribution({ parts, onInspect, mode, unit = "atendimentos" }: DistributionProps) {
  const [expanded, setExpanded] = useState(false);
  const { visible, filtered, legend, reset } = useLegend(parts);
  const total = visible.reduce((sum, item) => sum + item.value, 0);
  const peak = Math.max(1, ...visible.map(item => item.value));
  const inspectVisible = () => onInspect(visible.map(item => item.key));
  const ratio = mode === "ratio";
  const donut = mode === "donut";
  const quantity = number.format(total);
  const fullTotal = parts.reduce((sum, item) => sum + item.value, 0);
  if (!parts.length) return <Typography color="text.secondary">Sem registros neste período.</Typography>;
  const positive = visible.includes(parts[0]) ? parts[0].value : 0;
  const label = fullTotal === 1 ? unit.replace(/s$/, "") : unit;
  return <Box sx={{ fontVariantNumeric: "tabular-nums" }}>
    <Box sx={{ ...row, justifyContent: "space-between", flexWrap: "wrap", mb: 1, minHeight: 32 }}>
      {ratio ? <Box>
        <ButtonBase disabled={!total} onClick={inspectVisible}
          sx={{ ...interactive, fontSize: "2rem", fontWeight: 850, letterSpacing: "-.04em" }}>
          {total ? share.format(positive / total) : "—"}
        </ButtonBase>
        <Typography variant="body2" color="text.secondary" aria-live="polite">
          {total ? number.format(positive) + " de " + quantity + " " + unit : "Sem medições visíveis"}
          {filtered && <Box component="span" sx={{ display: "block", fontWeight: 700 }}>
            Filtro ativo · período completo {fullTotal ? share.format(parts[0].value / fullTotal) : "—"}
          </Box>}
        </Typography>
      </Box> : <Typography variant="body2" sx={{ fontWeight: 750 }} aria-live="polite">
        {filtered ? quantity + " de " + number.format(fullTotal) : quantity} {label}
      </Typography>}
      {(!ratio || filtered) && reset}
    </Box>
    {ratio && <Box sx={{ ...row, gap: 0, mb: 1 }}>
      {visible.map(item => item.value > 0 && <ButtonBase key={item.key} aria-label={"Consultar " + item.name}
        onClick={() => onInspect([item.key])} sx={{ ...interactive, height: 26, width: 100 * item.value / total + "%" }}>
        <Box sx={{ ...track, width: "100%", bgcolor: item.color }} />
      </ButtonBase>)}
    </Box>}
    <Box sx={donut ? { display: "grid", gridTemplateColumns: "minmax(150px, 38%) minmax(0, 1fr)", gap: 1.5,
      alignItems: "center", "@container (max-width: 480px)": { gridTemplateColumns: "1fr" } } : {}}>
      {donut && <Box sx={{ position: "relative", height: 210, minWidth: 0 }}>
        {!!total && <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={visible} nameKey="name" dataKey="value" innerRadius="70%" outerRadius="96%"
              startAngle={90} endAngle={-270} paddingAngle={visible.length > 1 ? 2 : 0} cornerRadius={4}
              stroke="none" isAnimationActive={false} cursor="pointer" onClick={(_, i) => onInspect([visible[i].key])}>
              {visible.map(part => <Cell key={part.key} fill={part.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>}
        <ButtonBase disabled={!total} onClick={inspectVisible} aria-label={"Consultar " + quantity + " " + (total === 1 ? unit.replace(/s$/, "") : unit)}
          sx={{ ...interactive, position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)",
            flexDirection: "column", typography: "h5", fontWeight: 850, px: .5 }}>
          {quantity}<Typography variant="caption" color="text.secondary">{filtered ? "Visíveis" : "Total"}</Typography>
        </ButtonBase>
      </Box>}
      <Box sx={{ minWidth: 0 }}>
        {parts.map((item, index) => {
          const active = visible.includes(item);
          return <Box key={item.key} sx={{ display: !expanded && index >= 7 ? "none" : "grid", displayPrint: "grid", alignItems: "center", gap: .75, minHeight: 43,
            gridTemplateColumns: mode === "bars" ? "minmax(0, 40%) minmax(0, 1fr)" : "minmax(0, 1fr) auto",
            "& + &": { borderTop: 1, borderColor: "divider" },
            "@container (max-width: 380px)": mode === "bars" ? { gridTemplateColumns: "1fr", gap: 0 } : {} }}>
            {legend(item)}
            <ButtonBase disabled={!active || !item.value} onClick={() => onInspect([item.key])}
              aria-label={"Ver " + item.name + " · " + item.value} sx={{ ...row, ...interactive, px: .75, py: 1, minHeight: 36,
                typography: "body2", fontWeight: 800, justifyContent: "end", "&:disabled": { color: "text.disabled" } }}>
              {mode === "bars" && <Box sx={{ ...track, flex: 1 }}>
                {active && <Box sx={{ ...track, width: item.value / peak * 100 + "%", minWidth: item.value ? 3 : 0, bgcolor: item.color }} />}
              </Box>}
              <Box component="span" sx={{ minWidth: "3ch", textAlign: "right" }}>{number.format(item.value)}</Box>
              {!ratio && <Typography variant="caption" color="text.secondary" sx={{ minWidth: "6ch", textAlign: "right" }}>
                {active && total ? share.format(item.value / total) : "—"}
              </Typography>}
            </ButtonBase>
          </Box>;
        })}
        {parts.length > 7 && <Button size="small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          sx={{ displayPrint: "none", color: "var(--hub-action-text)" }}>
          {expanded ? "Mostrar menos" : "Mostrar mais (" + (parts.length - 7) + ")"}
        </Button>}
      </Box>
    </Box>
    {!ratio && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1, displayPrint: "none" }}>
      Os nomes filtram os dados. O gráfico e os valores abrem os registros.
    </Typography>}
  </Box>;
}

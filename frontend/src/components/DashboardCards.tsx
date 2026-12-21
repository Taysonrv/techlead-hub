import { useState, type ReactNode } from "react";
import { Box, Card, CardContent, FormControl, MenuItem, Select, Stack, Typography, useTheme } from "@mui/material";
import { Pie, PieChart, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { useColorMode } from "../context/ColorModeContext";
import { analyticalPanelSx } from "../theme/layoutTokens";
import { FavoriteAction } from "./FavoriteAction";
type RankingItem={label:string; total:number};
type CardPeriod = "7d" | "30d" | "60d" | "90d" | "month" | "semester" | "year";
export function CardBase({
  children,
}: {
  children:
    ReactNode;
}) {
  const { mode } = useColorMode();
  const isDark = mode === "dark";
  return (
    <Card
      elevation={0}
      sx={{
        ...analyticalPanelSx,
        containerType:"inline-size",
        border: "1px solid",
        borderColor: isDark ? "rgba(80,157,190,.22)" : "rgba(30,96,130,.13)",
        borderRadius: { xs: 2.5, md: 3 },
        background: isDark
          ? "radial-gradient(ellipse at 100% 0%, rgba(32,173,197,.10), transparent 38%), linear-gradient(145deg, #0D2236 0%, #0A192A 100%)"
          : "radial-gradient(ellipse at 100% 0%, rgba(35,173,191,.07), transparent 38%), linear-gradient(145deg, #FFFFFF 0%, #F5FAFC 100%)",
        boxShadow: isDark ? "0 16px 40px rgba(0,0,0,.17), inset 0 1px 0 rgba(255,255,255,.025)" : "0 14px 34px rgba(21,54,76,.055), inset 0 1px 0 rgba(255,255,255,.8)",
        transition: "border-color .18s ease, box-shadow .18s ease, transform .18s ease",
        "&:before": { content: '""', position: "absolute", inset: "0 0 auto", height: 2, background: "linear-gradient(90deg, transparent, rgba(42,205,201,.8), rgba(56,189,248,.65), transparent)", opacity: isDark ? .72 : .48 },
        "&:hover": {
          borderColor: isDark ? "rgba(56,189,248,.34)" : "rgba(30,140,166,.26)",
          transform: "translateY(-1px)",
          boxShadow: isDark ? "0 20px 48px rgba(0,0,0,.22)" : "0 18px 40px rgba(21,54,76,.08)",
        },
      }}
    >
      <CardContent
        sx={{
          p: { xs: 1.75, sm: 2.25 },
          "&:last-child": { pb: { xs: 1.75, sm: 2.25 } },
        }}
      >
        {children}
      </CardContent>
    </Card>
  );
}

export function CardPeriodHeader({ title, subtitle, value, onChange }: { title: string; subtitle: string; value?: CardPeriod; onChange?: (value: CardPeriod) => void }) {
  return <Box id={"section-" + encodeURIComponent(title)} sx={{ display: "grid", gridTemplateRows: "auto auto", justifyItems: "center", gap: .75, minHeight: value ? 76 : "auto" }}>
    <Box sx={{ textAlign: "center", minWidth: 0 }}>
      <Typography sx={{ fontWeight: 850, fontSize: "1.05rem", lineHeight: 1.25 }}>{title}</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .35 }}>{subtitle}</Typography>
    </Box>
    <FavoriteAction title={title} targetId={"section-" + encodeURIComponent(title)} />
    {value && onChange && <FormControl size="small" sx={{ width: { xs: "100%", sm: 152 }, maxWidth: "100%", minWidth: 0 }}>
      <Select inputProps={{ "aria-label": `Período de ${title}` }} value={value} onChange={(event) => onChange(event.target.value as CardPeriod)} sx={{ minHeight: 40, borderRadius: "8px", bgcolor: "background.paper", fontSize: ".875rem", fontWeight: 650, "& .MuiSelect-select": { py: 1.05, px: 1.4, pr: "36px !important", display: "flex", alignItems: "center" } }}>
        <MenuItem value="7d">Últimos 7 dias</MenuItem><MenuItem value="30d">Últimos 30 dias</MenuItem><MenuItem value="60d">Últimos 60 dias</MenuItem><MenuItem value="90d">Últimos 90 dias</MenuItem><MenuItem value="month">Este mês</MenuItem><MenuItem value="semester">Este semestre</MenuItem><MenuItem value="year">Este ano</MenuItem>
      </Select>
    </FormControl>}
  </Box>;
}

export function DonutAnalysisCard({
  title,
  subtitle,
  data,
  colors,
  onItemClick,
  inspectLegend = false,
  period,
  onPeriodChange,
}: {
  title: string;
  subtitle: string;
  data: RankingItem[];
  colors: readonly string[];
  inspectLegend?: boolean;
  onItemClick?: (label: string) => void;
  period?: CardPeriod;
  onPeriodChange?: (period: CardPeriod) => void;
}) {
  const theme = useTheme();
  const [hiddenItems, setHiddenItems] = useState<Set<string>>(() => new Set());
  const visibleData = data.filter((item) => !hiddenItems.has(item.label));
  const total = visibleData.reduce((sum, item) => sum + item.total, 0);
  const chartData = visibleData.length > 0 ? visibleData : data;
  const toggleItem = (label: string) => setHiddenItems((current) => {
    const next = new Set(current);
    if (next.has(label)) next.delete(label);
    else if (data.length - next.size > 1) next.add(label);
    return next;
  });

  return (
    <CardBase>
      <CardPeriodHeader title={title} subtitle={subtitle} value={period} onChange={onPeriodChange} />
      <Box sx={{
        display: "grid",
        gridTemplateColumns: "1fr",
        "@container (min-width: 510px)":{gridTemplateColumns:"minmax(205px,.8fr) minmax(0,1.2fr)"},
        gap: { xs: .75, md: 1.5 },
        alignItems: "center",
        mt: 1.25,
        minHeight: { xs: 0, md: 210 },
      }}>
        <Box sx={{ height: { xs: 190, sm: 200, md: 210 }, minWidth: 0, position: "relative" }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                isAnimationActive={false}
                data={chartData}
                dataKey="total"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={56}
                outerRadius={82}
                paddingAngle={2}
                cornerRadius={5}
                stroke={theme.palette.background.paper}
                strokeWidth={1.5}
                onClick={(_entry, index) => {
                  const item = chartData[index];
                  if (item) onItemClick?.(item.label);
                }}
                style={{ cursor: onItemClick ? "pointer" : "default" }}
              >
                {chartData.map((item, chartIndex) => {
                  const index = data.findIndex((row) => row.label === item.label);
                  return <Cell key={`${item.label}-${chartIndex}`} fill={colors[index % colors.length]} />;
                })}
              </Pie>
              <Tooltip cursor={false} />
            </PieChart>
          </ResponsiveContainer>
          <Box sx={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", pointerEvents: "none", textAlign: "center" }}>
            <Typography sx={{ fontSize: "1.42rem", fontWeight: 900, lineHeight: 1 }}>{total}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>tickets</Typography>
          </Box>
        </Box>

        <Box sx={{
          display: "grid",
          gridTemplateColumns: "1fr",
          "@container (min-width: 660px)":{gridTemplateColumns:data.length>4?"repeat(2,minmax(0,1fr))":"1fr"},
          columnGap: 1.25,
          rowGap: .3,
          alignContent: "center",
          minWidth: 0,
        }}>
          {data.map((item, index) => {
            const active = !hiddenItems.has(item.label);
            const percentage = total > 0 && active ? Math.round((item.total / total) * 100) : 0;
            return (
              <Box
                key={`${item.label}-${index}`}
                component="button" type="button" aria-pressed={inspectLegend ? undefined : active} onClick={() => inspectLegend ? onItemClick?.(item.label) : toggleItem(item.label)}
                sx={{
                  display: "grid",
                  gridTemplateColumns: "10px minmax(0,1fr) auto",
                  alignItems: "center",
                  gap: .8,
                  cursor: "pointer", border:0, color:"inherit", background:"none",textAlign:"left",
                  px: .8,
                  py: .55,
                  borderRadius: 1.5,
                  opacity: active ? 1 : .38,
                  transition: "background-color .16s ease, opacity .16s ease",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: colors[index % colors.length], boxShadow: `0 0 8px ${colors[index % colors.length]}` }} />
                <Typography variant="caption" noWrap title={item.label} sx={{ fontWeight: 650 }}>{item.label}</Typography>
                <Stack direction="row" spacing={.7} sx={{ alignItems: "baseline" }}>
                  <Typography variant="caption" sx={{ fontWeight: 900 }}>{item.total}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ minWidth: 28, textAlign: "right" }}>{percentage}%</Typography>
                </Stack>
              </Box>
            );
          })}
        </Box>
      </Box>
    </CardBase>
  );
}

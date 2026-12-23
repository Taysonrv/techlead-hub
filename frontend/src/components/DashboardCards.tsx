import { HubCardHeader } from "./HubCardHeader";
import { useState, type ReactNode } from "react";
import { Box, Card, CardContent, FormControl, MenuItem, Select, Stack, Typography, useTheme } from "@mui/material";
import { Pie, PieChart, Cell, ResponsiveContainer, Tooltip } from "recharts";
import DonutLargeOutlined from "@mui/icons-material/DonutLargeOutlined";
import { analyticalPanelSx } from "../theme/layoutTokens";
import { FavoriteAction } from "./FavoriteAction";
type RankingItem={label:string; total:number};
type CardPeriod = "7d" | "30d" | "60d" | "90d" | "month" | "semester" | "year";
export function CardBase({ children }: { children: ReactNode }) {
  return <Card elevation={0} sx={{ ...analyticalPanelSx, containerType: "inline-size" }}>
    <CardContent sx={{ p: "var(--hub-card-pad)", "&:last-child": { pb: "var(--hub-card-pad)" } }}>
      {children}
    </CardContent>
  </Card>;
}

export function CardPeriodHeader({ title, subtitle, icon, value, onChange }: {
  title: string; subtitle: string; icon?: ReactNode; value?: CardPeriod; onChange?: (value: CardPeriod) => void;
}) {
  const id = "section-" + encodeURIComponent(title);
  return <Box id={id} sx={{ mb: 2, scrollMarginTop: 92 }}>
    <HubCardHeader title={title} subtitle={subtitle} icon={icon} tools={<FavoriteAction title={title} targetId={id} />}>
      {value && onChange && <FormControl size="small" sx={{ width: 180, maxWidth: "100%" }}>
        <Select inputProps={{ "aria-label": `Período de ${title}` }} value={value}
          onChange={event => onChange(event.target.value as CardPeriod)}>
          <MenuItem value="7d">Últimos 7 dias</MenuItem>
          <MenuItem value="30d">Últimos 30 dias</MenuItem>
          <MenuItem value="60d">Últimos 60 dias</MenuItem>
          <MenuItem value="90d">Últimos 90 dias</MenuItem>
          <MenuItem value="month">Este mês</MenuItem>
          <MenuItem value="semester">Este semestre</MenuItem>
          <MenuItem value="year">Este ano</MenuItem>
        </Select>
      </FormControl>}
    </HubCardHeader>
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
  const enabled = data.filter(item => !hiddenItems.has(item.label));
  const visibleData = enabled.length ? enabled : data;
  const total = visibleData.reduce((sum, item) => sum + item.total, 0);
  const chartData = visibleData;
  const toggleItem = (label: string) => setHiddenItems((current) => {
    const next = new Set(data.filter(item => current.has(item.label) && enabled.length).map(item => item.label));
    if (next.has(label)) next.delete(label);
    else if (data.length - next.size > 1) next.add(label);
    return next;
  });

  return (
    <CardBase>
      <CardPeriodHeader icon={<DonutLargeOutlined />} title={title} subtitle={subtitle} value={period} onChange={onPeriodChange} />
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
          rowGap: .75,
          alignContent: "center",
          minWidth: 0,
        }}>
          {data.map((item, index) => {
            const active = !enabled.length || !hiddenItems.has(item.label);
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
                  cursor: "pointer", border: "1px solid", borderColor: "divider", color:"inherit", background:"transparent",textAlign:"left",
                  px: .8,
                  py: .95,
                  borderRadius: 1.5,
                  opacity: active ? 1 : .65,
                  transition: "background-color .16s ease, opacity .16s ease",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: colors[index % colors.length] }} />
                <Typography variant="caption" title={item.label} sx={{ fontWeight: 650, overflowWrap: "anywhere", fontSize: ".85rem" }}>{item.label}</Typography>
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

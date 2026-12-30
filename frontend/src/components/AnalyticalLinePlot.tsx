import { nearestSeries } from "../utils/nearestSeries";
import { useEffect, useId, useRef, useState } from "react";
import { Box, Stack, Typography } from "@mui/material";

export type PlotRow = { key: string; label: string; [field: string]: string | number | null };
export type PlotSeries = { key: string; name: string; color: string };

type Props = {
  data: PlotRow[];
  series: PlotSeries[];
  onInspect?: (key: string, series: string) => void;
  inspectNearest?: boolean;
  percent?: boolean;
  emptyMessage?: string;
};

export function AnalyticalLinePlot({ data, series, onInspect, inspectNearest, percent, emptyMessage = "Sem dados neste intervalo." }: Props) {
  const gradient = useId();
  const container = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(720);
  const values = series.map(item => data.map(row => {
    const value = row[item.key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }));
  const maximum = values.flat().reduce<number>((max, value) => Math.max(max, value ?? 0), 0);
  const measuredIndexes = data.flatMap((_, index) => values.some(line => line[index] !== null) ? [index] : []);
  const singleInterval = measuredIndexes.length === 1;
  const drawLines = measuredIndexes.length > 0 && !singleInterval;

  useEffect(() => {
    const element = container.current;
    if (!drawLines || !element) return;
    const update = () => {
      const width = Math.round(element.clientWidth);
      if (width > 0) setMeasuredWidth(width);
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [drawLines]);

  if (!measuredIndexes.length) {
    return <Box sx={{ py: 4, textAlign: "center" }}>
      <Typography variant="body2" color="text.secondary">
        {series.length ? emptyMessage : "Nenhuma série selecionada."}
      </Typography>
    </Box>;
  }

  const format = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + (percent ? "%" : "");
  if (singleInterval) {
    const index = measuredIndexes[0]!;
    const row = data[index]!;
    return <Stack spacing={1.25} sx={{ py: 1.5 }}>
      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>{row.label}</Typography>
      {series.map((item, seriesIndex) => {
        const value = values[seriesIndex]?.[index] ?? null;
        const inspect = onInspect && value !== null ? () => onInspect(row.key, item.key) : undefined;
        const formatted = value === null ? "N/D" : format(value);
        return <Box key={item.key} component={inspect ? "button" : "div"} type={inspect ? "button" : undefined}
          onClick={inspect} aria-label={inspect ? `Consultar ${item.name} em ${row.label}: ${formatted}` : undefined}
          sx={{
            width: "100%", minWidth: 0, border: 0, borderRadius: 1.5, bgcolor: "action.hover",
            textAlign: "left", px: 1.5, py: 1, color: "text.primary", cursor: inspect ? "pointer" : undefined,
            "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
          }}>
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline", gap: 1 }}>
            <Typography variant="body2" sx={{ fontWeight: 650 }}>{item.name}</Typography>
            <Typography variant="body2" sx={{ fontWeight: 850, fontVariantNumeric: "tabular-nums" }}>{formatted}</Typography>
          </Stack>
          {value !== null && <Box aria-hidden="true" sx={{ height: 8, mt: .75, borderRadius: 3, bgcolor: "var(--hub-card-track)", overflow: "hidden" }}>
            <Box sx={{ width: `${percent ? value : 100 * value / Math.max(maximum, 1)}%`, height: "100%", bgcolor: item.color }} />
          </Box>}
        </Box>;
      })}
    </Stack>;
  }

  const width = Math.max(180, measuredWidth);
  const height = width < 500 ? 242 : Math.min(350, Math.max(265, Math.round(width * .25)));
  const left = percent ? 48 : 44, right = 38, top = 18, bottom = 38;
  const plotWidth = width - left - right;
  const ceiling = percent ? 100 : Math.max(4, Math.ceil(maximum / 4) * 4);
  const x = (index: number) => data.length === 1
    ? left + plotWidth / 2
    : left + index / (data.length - 1) * plotWidth;
  const y = (value: number) => height - bottom - Math.max(0, Math.min(ceiling, value)) / ceiling * (height - top - bottom);
  const labelCount = Math.min(data.length, Math.max(2, Math.floor(plotWidth / 88) + 1));
  const labelIndexes = new Set(Array.from({ length: labelCount }, (_, index) =>
    Math.round(index * (data.length - 1) / Math.max(1, labelCount - 1))));

  return <Box ref={container} sx={{ width: "100%", minWidth: 0, lineHeight: 0 }}>
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role={onInspect ? "group" : "img"}
      aria-label="Evolução dos indicadores no período" style={{ display: "block", overflow: "visible", cursor: inspectNearest ? "pointer" : undefined }}
      onClick={event => {
        if (!onInspect || percent) return;
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const point = event.currentTarget.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const local = point.matrixTransform(matrix.inverse());
        if (local.x < left || local.x > width - right || local.y < top || local.y > height - bottom) return;
        const position = (local.x - left) / plotWidth * (data.length - 1);
        const index = Math.round(position);
        if (!inspectNearest) {
          onInspect(data[index]!.key, series.length === 1 ? series[0]!.key : "tickets");
          return;
        }
        const nearest = nearestSeries(values, position, local.y, y);
        if (nearest != null) onInspect(data[index]!.key, series[nearest].key);
      }}>
      {series.length === 1 && <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={series[0].color} stopOpacity={.3} />
          <stop offset="100%" stopColor={series[0].color} stopOpacity={.01} />
        </linearGradient>
      </defs>}
      {[0, 1, 2, 3, 4].map(tick => {
        const value = ceiling * tick / 4;
        return <g key={tick}>
          <line x1={left} x2={width - right} y1={y(value)} y2={y(value)} stroke="currentColor" opacity={.12} strokeDasharray="3 4" />
          <text x={left - 9} y={y(value) + 4} textAnchor="end" fill="currentColor" fontSize={12}>{format(value)}</text>
        </g>;
      })}
      {data.map((row, index) => labelIndexes.has(index)
        && <text key={row.key} x={x(index)} y={height - 14} textAnchor="middle" fill="currentColor" fontSize={12}>{row.label}</text>)}
      {series.map((item, seriesIndex) => {
        const points = values[seriesIndex]!;
        const segments: string[][] = [[]];
        points.forEach((value, index) => {
          const segment = segments[segments.length - 1]!;
          if (value !== null) segment.push(`${x(index)},${y(value)}`);
          else if (segment.length) segments.push([]);
        });
        return <g key={item.key}>
          {series.length === 1 && segments.map((segment, index) => segment.length > 1 &&
            <polygon key={index} pointerEvents="none" fill={`url(#${gradient})`}
              points={`${segment[0].split(",")[0]},${y(0)} ${segment.join(" ")} ${segment.at(-1)!.split(",")[0]},${y(0)}`} />)}
          {segments.map((segment, index) => segment.length > 1
            && <polyline key={index} points={segment.join(" ")} fill="none" stroke={item.color}
              strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
          {points.map((value, index) => {
            if (value === null) return null;
            const row = data[index]!;
            const label = `${item.name} em ${row.label}: ${format(value)}`;
            const matching = values.flatMap((line, other) => line[index] === value ? [other] : []);
            const offset = (matching.indexOf(seriesIndex) - (matching.length - 1) / 2) * 8;
            return <circle key={row.key} cx={x(index) + offset} cy={y(value)} r={data.length > 31 ? 2 : 4} fill="var(--hub-surface)" stroke={item.color} strokeWidth={2}
              role={onInspect ? "button" : undefined} tabIndex={onInspect ? 0 : undefined}
              aria-label={onInspect ? `Consultar ${label}` : label} style={{ cursor: onInspect ? "pointer" : "default" }}
              onClick={event => { event.stopPropagation(); onInspect?.(row.key, item.key); }}
              onKeyDown={event => {
                if (!onInspect || (event.key !== "Enter" && event.key !== " ")) return;
                event.preventDefault();
                onInspect(row.key, item.key);
              }}>
              <title>{label}</title>
            </circle>;
          })}
        </g>;
      })}
    </svg>
  </Box>;
}

import { Box, Typography } from "@mui/material";

export type PlotRow = { key: string; label: string; [field: string]: string | number | null };
export type PlotSeries = { key: string; name: string; color: string };

type Props = {
  data: PlotRow[];
  series: PlotSeries[];
  onInspect?: (key: string, series: string) => void;
  percent?: boolean;
  emptyMessage?: string;
};

export function AnalyticalLinePlot({ data, series, onInspect, percent, emptyMessage = "Sem dados neste intervalo." }: Props) {
  const values = series.map(item => data.map(row => {
    const value = row[item.key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }));
  const maximum = values.flat().reduce<number>((max, value) => Math.max(max, value ?? 0), 0);
  if (!values.some(line => line.some(value => value !== null))) {
    return <Box sx={{ py: 4, textAlign: "center" }}>
      <Typography variant="body2" color="text.secondary">
        {series.length ? emptyMessage : "Nenhuma série selecionada."}
      </Typography>
    </Box>;
  }

  const width = 720, height = 280, left = 48, right = 30, top = 18, bottom = 44;
  const ceiling = percent ? 100 : Math.max(4, Math.ceil(maximum / 4) * 4);
  const x = (index: number) => data.length === 1
    ? (left + width - right) / 2
    : left + index / (data.length - 1) * (width - left - right);
  const y = (value: number) => height - bottom - Math.max(0, Math.min(ceiling, value)) / ceiling * (height - top - bottom);
  const tickEvery = Math.max(1, Math.ceil((data.length - 1) / 6));
  const format = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + (percent ? "%" : "");

  return <Box sx={{ width: "100%", minWidth: 0, lineHeight: 0 }}>
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={260} role={onInspect ? "group" : "img"}
      aria-label="Evolução dos indicadores no período" style={{ display: "block", overflow: "visible" }}
      onClick={event => {
        if (!onInspect || percent) return;
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const point = event.currentTarget.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const local = point.matrixTransform(matrix.inverse());
        if (local.x < left || local.x > width - right || local.y < top || local.y > height - bottom) return;
        const index = Math.round((local.x - left) / (width - left - right) * (data.length - 1));
        onInspect(data[index]!.key, series.length === 1 ? series[0]!.key : "tickets");
      }}>
      {[0, 1, 2, 3, 4].map(tick => {
        const value = ceiling * tick / 4;
        return <g key={tick}>
          <line x1={left} x2={width - right} y1={y(value)} y2={y(value)} stroke="currentColor" opacity={.12} strokeDasharray="3 4" />
          <text x={left - 9} y={y(value) + 4} textAnchor="end" fill="currentColor" fontSize={12}>{format(value)}</text>
        </g>;
      })}
      {data.map((row, index) => (index % tickEvery === 0 || index === data.length - 1)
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
          {segments.map((segment, index) => segment.length > 1
            && <polyline key={index} points={segment.join(" ")} fill="none" stroke={item.color}
              strokeWidth={3} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
          {points.map((value, index) => {
            if (value === null) return null;
            const row = data[index]!;
            const label = `${item.name} em ${row.label}: ${format(value)}`;
            return <circle key={row.key} cx={x(index)} cy={y(value)} r={5} fill={item.color} stroke="white" strokeWidth={1.5}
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

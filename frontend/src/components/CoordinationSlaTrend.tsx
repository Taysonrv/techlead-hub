import { useMemo } from "react";
import { SelectableLines } from "./ExecutiveChartControls";
import { aliareColors } from "../theme/theme";
import { coordinationGrainAdjective, formatCoordinationRange, type CoordinationRange } from "../utils/coordinationPeriod";
import {
  buildCoordinationSlaTrend, measuredCoordinationSlaRows, type CoordinationSlaMeasurement, type CoordinationSlaTrendMetric,
} from "../utils/coordinationSlaTrend";

export type SlaMonthlyTrend = {
  month: string;
  label: string;
  total: number;
  concluded: number;
  supportWithinPct: number;
  factoryWithinPct: number;
  totalWithinPct: number;
};

const series: Array<{ key: CoordinationSlaTrendMetric; name: string; color: string }> = [
  { key: "supportWithinPct", name: "OLA Suporte", color: aliareColors.info },
  { key: "factoryWithinPct", name: "OLA Desenvolvimento", color: aliareColors.green },
  { key: "totalWithinPct", name: "SLA concluído", color: aliareColors.warning },
];

export function CoordinationSlaTrend({ rows, monthly, startDate, endDate, onInspect }: CoordinationRange & {
  rows: CoordinationSlaMeasurement[];
  monthly: SlaMonthlyTrend[];
  onInspect: (title: string, ids: number[]) => void;
}) {
  const trend = useMemo(() => buildCoordinationSlaTrend(rows, { startDate, endDate }), [rows, startDate, endDate]);
  const legacy = rows.length > 0 && !rows.some(row => row.ticketCreatedAt);
  const data = legacy ? monthly.map(month => ({
    ...month,
    supportWithinPct: month.total ? month.supportWithinPct : null,
    factoryWithinPct: month.concluded ? month.factoryWithinPct : null,
    totalWithinPct: month.concluded ? month.totalWithinPct : null,
  })) : trend.data;
  return <SelectableLines
    title={`Tendência ${legacy ? "mensal" : coordinationGrainAdjective[trend.grain]} de cumprimento`}
    description={legacy
      ? "Base mensal pela abertura da Task. Desenvolvimento e SLA final consideram Tasks concluídas."
      : "Abertura do ticket. O SLA final considera apenas correções com Task concluída."}
    data={data}
    series={series}
    percent
    emptyMessage="Sem dados suficientes para medir SLA e OLA neste período."
    onInspect={legacy ? undefined : (date, key) => {
      const bucket = trend.buckets.find(item => item.startDate === date);
      const metric = series.find(item => item.key === key);
      if (!bucket || !metric) return;
      const ids = measuredCoordinationSlaRows(bucket.items, metric.key).map(row => row.movideskId);
      onInspect(`${metric.name} · ${formatCoordinationRange(bucket)}`, ids);
    }}
  />;
}

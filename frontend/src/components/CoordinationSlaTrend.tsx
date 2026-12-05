import { useMemo } from "react";
import { SelectableLines } from "./ExecutiveChartControls";
import { ExecutiveSection } from "./ExecutiveSection";
import { aliareColors } from "../theme/theme";
import { coordinationGrainAdjective, formatCoordinationRange, type CoordinationRange } from "../utils/coordinationPeriod";
import {
  buildCoordinationSlaTrend, measuredCoordinationSlaRows, type CoordinationSlaMeasurement, type CoordinationSlaTrendMetric, type SlaMonthlyTrend,
} from "../utils/coordinationSlaTrend";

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
  const trend = useMemo(() => buildCoordinationSlaTrend(rows, { startDate, endDate }, monthly), [rows, monthly, startDate, endDate]);
  return <ExecutiveSection
    title={`Tendência ${coordinationGrainAdjective[trend.grain]} de cumprimento`}
    subtitle={trend.source === "ticket"
      ? "Pela abertura do ticket. O SLA final considera Tasks concluídas."
      : "Pela abertura da Task. Desenvolvimento e SLA final consideram Tasks concluídas."}
    accent={aliareColors.info}
    compact
  >
    <SelectableLines title="" description="" embedded data={trend.data} series={series} percent
      emptyMessage="Sem dados suficientes para medir SLA e OLA neste período."
      onInspect={trend.source === "monthly" ? undefined : (date, key) => {
        const bucket = trend.buckets.find(item => item.startDate === date);
        const metric = series.find(item => item.key === key);
        if (!bucket || !metric) return;
        const ids = measuredCoordinationSlaRows(bucket.items, metric.key, trend.source === "task").map(row => row.movideskId);
        onInspect(`${metric.name} · ${formatCoordinationRange(bucket)}`, ids);
      }}
    />
  </ExecutiveSection>;
}

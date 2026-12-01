export type CoordinationRange = { startDate: string; endDate: string };
export type CoordinationPreset = "semester" | "month" | "lastMonth" | "30d" | "90d" | "custom";

const dayMs = 86_400_000;
const brasiliaOffsetMs = 3 * 3_600_000;
const dayKey = (value: number) => new Date(value).toISOString().slice(0, 10);
const dayTimestamp = (value: string) => Date.parse(`${value}T00:00:00.000Z`);
const fullDate = (value: string) => value.split("-").reverse().join("/");
const shortDate = (value: string) => fullDate(value).slice(0, 5);
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });

export function coordinationPresetRange(preset: Exclude<CoordinationPreset, "custom">, now = new Date()): CoordinationRange {
  const today = new Date(now.getTime() - brasiliaOffsetMs);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  let endDate = dayKey(today.getTime());
  let startDate: string;
  switch (preset) {
    case "semester":
      startDate = dayKey(Date.UTC(year, month < 6 ? 0 : 6, 1));
      break;
    case "month":
      startDate = dayKey(Date.UTC(year, month, 1));
      break;
    case "lastMonth":
      startDate = dayKey(Date.UTC(year, month - 1, 1));
      endDate = dayKey(Date.UTC(year, month, 0));
      break;
    default:
      startDate = dayKey(dayTimestamp(endDate) - (preset === "30d" ? 29 : 89) * dayMs);
  }
  return { startDate, endDate };
}

export function coordinationRangeDays({ startDate, endDate }: CoordinationRange) {
  const start = dayTimestamp(startDate);
  const end = dayTimestamp(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return 0;
  if (dayKey(start) !== startDate || dayKey(end) !== endDate) return 0;
  return (end - start) / dayMs + 1;
}

export function formatCoordinationRange({ startDate, endDate }: CoordinationRange) {
  return startDate === endDate ? fullDate(startDate) : `${fullDate(startDate)} a ${fullDate(endDate)}`;
}

export const coordinationGrainAdjective = { day: "diária", week: "semanal", month: "mensal" } as const;

export function groupCoordinationTimeline<T>(
  rows: readonly T[],
  range: CoordinationRange,
  getOpenedAt: (row: T) => string | undefined,
) {
  const days = coordinationRangeDays(range);
  const grain: keyof typeof coordinationGrainAdjective = days > 31 ? "month" : days > 7 ? "week" : "day";
  const buckets: Array<CoordinationRange & { label: string; items: T[]; start: number; end: number }> = [];
  if (!days || !rows.length) return { grain, buckets };

  const cutoff = dayTimestamp(range.endDate) + dayMs;
  for (let start = dayTimestamp(range.startDate); start < cutoff;) {
    const day = new Date(start);
    const nextMonth = Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1);
    const daysToMonday = 7 - (day.getUTCDay() + 6) % 7;
    const boundary = grain === "month" ? nextMonth : start + (grain === "week" ? daysToMonday : 1) * dayMs;
    const end = Math.min(boundary, cutoff);
    const startDate = dayKey(start);
    const endDate = dayKey(end - dayMs);
    let label = grain === "month" ? monthLabel.format(day).replace(".", "") : shortDate(startDate);
    if (grain === "week" && startDate !== endDate) label += `–${shortDate(endDate)}`;
    buckets.push({ startDate, endDate, label, start, end, items: [] });
    start = end;
  }

  for (const row of rows) {
    const timestamp = Date.parse(getOpenedAt(row) ?? "") - brasiliaOffsetMs;
    buckets.find(bucket => timestamp >= bucket.start && timestamp < bucket.end)?.items.push(row);
  }
  return { grain, buckets: buckets.some(bucket => bucket.items.length) ? buckets : [] };
}

export type CoordinationRange = { startDate: string; endDate: string };
export const coordinationPeriodOptions = [
  ["month", "Este mês"],
  ["lastMonth", "Mês passado"],
  ["7d", "Últimos 7 dias"],
  ["30d", "Últimos 30 dias"],
  ["60d", "Últimos 60 dias"],
  ["90d", "Últimos 90 dias"],
  ["semester", "Este semestre"],
  ["year", "Este ano"],
  ["custom", "Personalizado"],
] as const;
export type CoordinationPreset = typeof coordinationPeriodOptions[number][0];
export type CoordinationFilterValues = CoordinationRange & {
  periodPreset: CoordinationPreset;
  client: string;
  slaTier: "auto" | "PADRAO" | "VIP";
};

export const defaultCoordinationClient = "BOM JESUS COOPERATIVA AGROINDUSTRIAL - LAPA-PR";
export const allCoordinationClients = "__ALL__";
export const coordinationClientLabel = (client: string) => client === allCoordinationClients ? "Todos os clientes em produção" : client;

const dayMs = 86_400_000;
const brasiliaOffsetMs = 3 * 3_600_000;
const dayKey = (value: number) => new Date(value).toISOString().slice(0, 10);
const dayTimestamp = (value: string) => Date.parse(`${value}T00:00:00.000Z`);
const fullDate = (value: string) => value.split("-").reverse().join("/");
const shortDate = (value: string) => fullDate(value).slice(0, 5);
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });

export function coordinationPresetRange(preset: Exclude<CoordinationPreset, "custom"> | "365d", now = new Date()): CoordinationRange {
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
    case "year":
      startDate = dayKey(Date.UTC(year, 0, 1));
      break;
    default:
      startDate = dayKey(dayTimestamp(endDate) - (parseInt(preset, 10) - 1) * dayMs);
  }
  return { startDate, endDate };
}

export function defaultCoordinationFilters(): CoordinationFilterValues {
  return { client: defaultCoordinationClient, slaTier: "auto", periodPreset: "semester", ...coordinationPresetRange("semester") };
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

/** The Movidesk business date is independent of the workstation time zone. */
export function brasiliaDateKey(date: Date) {
  return dayKey(date.getTime() - brasiliaOffsetMs);
}

export function validOperationalRange(range: CoordinationRange, today: string) {
  return coordinationRangeDays(range) > 0 && range.endDate <= today;
}

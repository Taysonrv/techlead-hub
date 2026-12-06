import { coordinationRangeDays, type CoordinationRange } from "./coordinationPeriod";

export function clientDateBounds({ startDate, endDate }: CoordinationRange) {
  return {
    start: new Date(startDate + "T00:00:00.000-03:00"),
    end: new Date(endDate + "T23:59:59.999-03:00"),
  };
}

export function previousClientRange(range: CoordinationRange): CoordinationRange {
  const start = new Date(range.startDate);
  const end = new Date(range.endDate);
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  const day = end.getUTCDate();
  const dateKey = (date: Date) => date.toISOString().slice(0, 10);

  if (start.getUTCDate() === 1 && year === end.getUTCFullYear() && month === end.getUTCMonth()) {
    const previousMonth = new Date(Date.UTC(year, month - 1, 1));
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const fullMonth = day === new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return {
      startDate: dateKey(previousMonth),
      endDate: dateKey(new Date(Date.UTC(year, month - 1, fullMonth ? lastDay : Math.min(day, lastDay)))),
    };
  }

  const previousStart = new Date(start);
  previousStart.setUTCDate(start.getUTCDate() - coordinationRangeDays(range));
  start.setUTCDate(start.getUTCDate() - 1);
  return { startDate: dateKey(previousStart), endDate: dateKey(start) };
}

import { calculateTimestampSla, type CalculatedSlaTicket } from "./timestampSla";

type MonthlySlaTicket = CalculatedSlaTicket & { createdDate: string };

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Twelve calendar months through the selected end date, using the same
 * local calendar and SLA cohorts as the Desempenho & SLA cards.
 * Response follows ticket creation; solution follows resolution, even if
 * the ticket was created in an earlier month. Missing measurements stay null.
 */
export function buildMonthlySla<T extends MonthlySlaTicket>(tickets: T[], end: Date) {
  if (!Number.isFinite(end.getTime())) return [];
  const buckets = new Map<string, { month: string; label: string; entries: T[]; resolved: T[] }>();
  for (let offset = 11; offset >= 0; offset--) {
    const date = new Date(end.getFullYear(), end.getMonth() - offset, 1);
    const month = monthKey(date);
    const label = date.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(".", "").replace(" de ", "/");
    buckets.set(month, { month, label, entries: [], resolved: [] });
  }

  function add(ticket: T, value: string | null | undefined, cohort: "entries" | "resolved") {
    if (!value) return;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date > end) return;
    buckets.get(monthKey(date))?.[cohort].push(ticket);
  }

  for (const ticket of tickets) {
    add(ticket, ticket.createdDate, "entries");
    add(ticket, ticket.resolvedDate, "resolved");
  }

  return Array.from(buckets.values(), bucket => ({
    month: bucket.month,
    label: bucket.label,
    response: calculateTimestampSla(bucket.entries, "response"),
    solution: calculateTimestampSla(bucket.resolved, "solution"),
  }));
}

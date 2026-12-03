import { normalizeOperationalText } from "./OperationalLifecycleRules";
import { resolveSupportCreator } from "./OperationalScope";

export const weeklyQualityTimeZone = "America/Sao_Paulo";
export type WeeklyQualitySchedule = { enabled: boolean; time: string; days: number[] };
export const defaultWeeklyQualitySchedule: WeeklyQualitySchedule = { enabled: true, time: "09:00", days: [5] };

const agendaClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: weeklyQualityTimeZone,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function isWeeklyQualityTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function weeklyQualityDays(value: unknown): number[] | null {
  if (value === undefined) return [...defaultWeeklyQualitySchedule.days];
  if (!Array.isArray(value) || !value.length || value.some(day => !Number.isInteger(day) || day < 0 || day > 6)) return null;
  return [...new Set<number>(value)].sort((left, right) => left - right);
}

export function qualityCalendarDate(now: Date) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    agendaClock.formatToParts(now).map(part => [part.type, part.value]),
  );
  return { date: new Date(`${year}-${month}-${day}T00:00:00.000Z`), time: `${hour}:${minute}` };
}

export function nextQualityDate(date: Date, days: readonly number[], startOffset = 0) {
  const next = new Date(date);
  const offset = Math.min(...days.map(day => (day - (date.getUTCDay() + startOffset) + 7) % 7));
  next.setUTCDate(next.getUTCDate() + startOffset + offset);
  return next;
}

export function weeklyQualityWindow(now: Date, time: string, days: readonly number[] = defaultWeeklyQualitySchedule.days) {
  const local = qualityCalendarDate(now);
  const dueToday = days.includes(local.date.getUTCDay()) && local.time >= time;
  return { due: dueToday ? local.date : null, next: nextQualityDate(local.date, days, dueToday ? 1 : 0) };
}

export const weeklyQualityIssues = [
  "ticketClosedTaskOpen", "ticketOpenTaskFinished", "ticketOpenTaskWithoutDelivery", "danglingTaskTickets",
  "firstResponseOverdue", "problemWithoutCause", "doubtWithoutReason", "withoutCategory", "withoutService",
  "awaitingReturnOverdue", "reopenedTickets", "excessiveOwnerHandoffs", "lowSatisfaction",
  "suspectedClassification", "genericSimerService", "suspectedServiceMismatch",
  "clientMismatch", "supportLinkDivergence", "duplicatedMovideskLinks", "activeTaskWithVersion",
] as const;

export type WeeklyQualityIssue = typeof weeklyQualityIssues[number];
type QualitySample = {
  id: number;
  movideskTicket: number | null;
  source: "MOVIDESK" | "AZURE";
  title: string;
  client: string | null;
  assignedToName: string | null;
  createdByName?: string | null;
  workItemType: string;
};

export type WeeklyQualityItem = Pick<QualitySample, "source" | "title" | "client" | "workItemType"> & {
  id: number;
  owner: string | null;
  issues: WeeklyQualityIssue[];
};

export function groupWeeklyQualityItems(rows: Partial<Record<WeeklyQualityIssue, readonly QualitySample[]>>) {
  const items = new Map<string, WeeklyQualityItem>();
  for (const issue of weeklyQualityIssues) {
    for (const row of rows[issue] ?? []) {
      const id = row.source === "MOVIDESK" ? row.movideskTicket : row.id;
      if (!id) continue;
      const key = `${row.source}:${id}`;
      const item = items.get(key);
      if (item) {
        if (!item.issues.includes(issue)) item.issues.push(issue);
        continue;
      }
      const owner = row.assignedToName?.trim() || (row.source === "AZURE" ? row.createdByName?.trim() : null) || null;
      items.set(key, { id, owner, title: row.title, client: row.client, source: row.source, workItemType: row.workItemType, issues: [issue] });
    }
  }
  return [...items.values()];
}

type QualityRecipient = { id: number; name: string; movideskOwnerName: string | null; eligible: boolean };

export function indexWeeklyQualityRecipients(users: readonly QualityRecipient[]) {
  const normalize = (value: string | null) => normalizeOperationalText(resolveSupportCreator(value) ?? value).replace(/\s+/g, " ");
  const explicit = new Map<string, QualityRecipient[]>();
  const fallback = new Map<string, QualityRecipient[]>();
  for (const user of users) {
    const mapped = user.movideskOwnerName?.trim();
    const name = normalize(mapped || user.name);
    if (!name) continue;
    const index = mapped ? explicit : fallback;
    index.set(name, [...(index.get(name) ?? []), user]);
  }
  return (owner: string | null) => {
    const key = normalize(owner);
    const matches = explicit.get(key) ?? fallback.get(key);
    const recipient = matches?.length === 1 ? matches[0] : undefined;
    return recipient?.eligible ? recipient.id : null;
  };
}

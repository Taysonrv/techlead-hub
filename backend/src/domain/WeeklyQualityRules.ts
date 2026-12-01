import { normalizeOperationalText } from "./OperationalLifecycleRules";
import { resolveSupportCreator } from "./OperationalScope";

export const weeklyQualityTimeZone = "America/Sao_Paulo";
export const defaultWeeklyQualitySchedule = { enabled: true, time: "09:00" };

const agendaClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: weeklyQualityTimeZone,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function isWeeklyQualityTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function weeklyQualityWindow(now: Date, time: string) {
  const { year, month, day, hour, minute } = Object.fromEntries(
    agendaClock.formatToParts(now).map(part => [part.type, part.value]),
  );
  const localDate = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  const daysToFriday = (5 - localDate.getUTCDay() + 7) % 7;
  const dueToday = daysToFriday === 0 && `${hour}:${minute}` >= time;
  const next = new Date(localDate);
  next.setUTCDate(next.getUTCDate() + (dueToday ? 7 : daysToFriday));
  return { due: dueToday ? localDate : null, next };
}

export const weeklyQualityIssues = [
  "ticketClosedTaskOpen", "ticketOpenTaskFinished", "ticketOpenTaskWithoutDelivery", "danglingTaskTickets",
  "problemWithoutCause", "doubtWithoutReason", "withoutCategory", "withoutService",
  "awaitingReturnOverdue", "reopenedTickets", "excessiveOwnerHandoffs", "lowSatisfaction",
  "suspectedClassification", "genericSimerService", "suspectedServiceMismatch",
  "clientMismatch", "supportLinkDivergence", "duplicatedMovideskLinks", "withoutTicket", "withoutClient", "activeTaskWithVersion",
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

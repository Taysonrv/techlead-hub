import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import {
  defaultWeeklyQualitySchedule, indexWeeklyQualityRecipients, isWeeklyQualityTime, nextQualityDate,
  qualityCalendarDate, weeklyQualityDays, weeklyQualityTimeZone, weeklyQualityWindow,
  type WeeklyQualityIssue, type WeeklyQualityItem, type WeeklyQualitySchedule,
} from "../domain/WeeklyQualityRules";
import { canAccessRoutine } from "../middlewares/roleMiddleware";
import { dataQualityService, type DataQualityService } from "./DataQualityService";

const scheduleKey = "WEEKLY_OPERATIONAL_QUALITY_SCHEDULE";
const pageSize = 25;
const dayMs = 86_400_000;

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export class WeeklyQualityReviewService {
  private personalReviewCache?: { expiresAt: number; items: Promise<WeeklyQualityItem[]> };

  constructor(
    private readonly db: typeof prisma = prisma,
    private readonly quality: Pick<DataQualityService, "weeklyReviewItems"> = dataQualityService,
  ) {}

  private async readSchedule(db: Pick<Prisma.TransactionClient, "systemSetting"> = this.db): Promise<WeeklyQualitySchedule> {
    const row = await db.systemSetting.findUnique({ where: { key: scheduleKey }, select: { value: true } });
    if (row) {
      try {
        const value = JSON.parse(row.value);
        const days = weeklyQualityDays(value?.days);
        if (typeof value?.enabled === "boolean" && isWeeklyQualityTime(value.time) && days) {
          return { enabled: value.enabled, time: value.time, days };
        }
      } catch {
        // A configuração padrão permite operar mesmo com um registro antigo inválido.
      }
    }
    return defaultWeeklyQualitySchedule;
  }

  async updateSchedule(schedule: Omit<WeeklyQualitySchedule, "days"> & { days?: number[] }, userId: number) {
    const days = schedule.days ?? (await this.readSchedule()).days;
    const value = JSON.stringify({ ...schedule, days });
    await this.db.systemSetting.upsert({
      where: { key: scheduleKey },
      create: { key: scheduleKey, value, encrypted: false, updatedById: userId },
      update: { value, encrypted: false, updatedById: userId },
    });
    return this.scheduleStatus(true);
  }

  async setPersonalSchedule(userId: number, schedule: WeeklyQualitySchedule | null) {
    if (schedule) {
      await this.db.weeklyQualityPersonalSchedule.upsert({
        where: { userId }, create: { userId, ...schedule }, update: schedule,
      });
    } else {
      await this.db.weeklyQualityPersonalSchedule.deleteMany({ where: { userId } });
    }
    return this.personalScheduleStatus(userId);
  }

  async personalScheduleStatus(userId: number, now = new Date()) {
    const [personal, team, receipt] = await Promise.all([
      this.db.weeklyQualityPersonalSchedule.findUnique({ where: { userId } }),
      this.scheduleStatus(false, now),
      this.db.weeklyQualityReviewDigest.findFirst({ where: { userId }, orderBy: { scheduledDate: "desc" } }),
    ]);
    const schedule = personal ?? team;
    const window = weeklyQualityWindow(now, schedule.time, schedule.days);
    const candidate = personal ? window.due ?? window.next : team.nextDate && new Date(team.nextDate);
    const next = candidate && receipt && receipt.scheduledDate >= candidate
      ? nextQualityDate(receipt.scheduledDate, schedule.days, 1) : candidate;
    return { enabled: schedule.enabled, days: schedule.days, time: schedule.time, timeZone: weeklyQualityTimeZone,
      inherited: !personal, nextDate: schedule.enabled && next ? dateKey(next) : null };
  }

  async scheduleStatus(includeTeam: boolean, now = new Date()) {
    const [schedule, lastRun] = await Promise.all([
      this.readSchedule(),
      this.db.weeklyQualityReviewRun.findFirst({ where: { teamProcessed: true }, orderBy: { scheduledDate: "desc" } }),
    ]);
    const window = weeklyQualityWindow(now, schedule.time, schedule.days);
    const due = window.due && (!lastRun || lastRun.scheduledDate < window.due) ? window.due : null;
    const candidate = due ?? window.next;
    const nextDate = lastRun && lastRun.scheduledDate >= candidate
      ? nextQualityDate(lastRun.scheduledDate, schedule.days, 1)
      : candidate;
    return {
      ...schedule, timeZone: weeklyQualityTimeZone,
      nextDate: schedule.enabled ? dateKey(nextDate) : null,
      ...(includeTeam ? { lastRun } : {}),
    };
  }

  private async resolveRecipients() {
    const users = await this.db.user.findMany({
      where: { active: true, approvalStatus: "APPROVED" },
      select: { id: true, name: true, movideskOwnerName: true, role: true, permissions: true },
    });
    return indexWeeklyQualityRecipients(users.map(user => ({ ...user, eligible: canAccessRoutine(user, "data-quality") })));
  }

  private currentReviewItems() {
    const now = Date.now();
    if (this.personalReviewCache && this.personalReviewCache.expiresAt > now) return this.personalReviewCache.items;
    const items = this.quality.weeklyReviewItems();
    const entry = { expiresAt: now + 60_000, items };
    this.personalReviewCache = entry;
    void items.catch(() => { if (this.personalReviewCache === entry) this.personalReviewCache = undefined; });
    return items;
  }

  async forUser(userId: number, requestedPage: number, issue?: WeeklyQualityIssue) {
    const [items, recipientId] = await Promise.all([this.currentReviewItems(), this.resolveRecipients()]);
    const mine = items.filter(item => recipientId(item.owner) === userId);
    const issueCounts: Partial<Record<WeeklyQualityIssue, number>> = {};
    let issues = 0;
    for (const item of mine) {
      issues += item.issues.length;
      for (const key of item.issues) issueCounts[key] = (issueCounts[key] ?? 0) + 1;
    }
    const filtered = issue ? mine.filter(item => item.issues.includes(issue)) : mine;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const page = Math.min(totalPages, Math.max(requestedPage, 1));
    return {
      pendingItems: mine.length, issues, issueCounts, page, totalPages,
      filteredTotal: filtered.length, items: filtered.slice((page - 1) * pageSize, page * pageSize),
    };
  }

  private async dueRecipients(db: Prisma.TransactionClient | typeof prisma, now: Date) {
    const day = qualityCalendarDate(now).date;
    const [team, run, personal, receipts] = await Promise.all([
      this.readSchedule(db),
      db.weeklyQualityReviewRun.findUnique({ where: { scheduledDate: day }, select: { teamProcessed: true } }),
      db.weeklyQualityPersonalSchedule.findMany({ where: { user: { active: true, approvalStatus: "APPROVED" } } }),
      db.weeklyQualityReviewDigest.findMany({ where: { scheduledDate: day }, select: { userId: true } }),
    ]);
    const sent = new Set(receipts.map(row => row.userId));
    const overrides = new Set(personal.map(row => row.userId));
    const teamDue = !run?.teamProcessed && team.enabled && Boolean(weeklyQualityWindow(now, team.time, team.days).due);
    const personalDue = new Set(personal.filter(row => !sent.has(row.userId) && row.enabled
      && weeklyQualityWindow(now, row.time, row.days).due).map(row => row.userId));
    return { day, teamDue, overrides, personalDue, sent };
  }

  async publishIfDue(now = new Date()) {
    const due = await this.dueRecipients(this.db, now);
    if (!due.teamDue && !due.personalDue.size) return null;
    const [items, recipientId] = await Promise.all([this.quality.weeklyReviewItems(now), this.resolveRecipients()]);
    return this.db.$transaction(async tx => {
      // Coordena os workers do navegador e do desktop que utilizam o mesmo banco.
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(81294017)`;
      const { day, teamDue, overrides, personalDue, sent } = await this.dueRecipients(tx, now);
      if (!teamDue && !personalDue.size) return null;
      const counts = new Map<number, { pendingItems: number; issues: number }>();
      // A verificação sem pendências também encerra a agenda pessoal daquele dia.
      for (const id of personalDue) counts.set(id, { pendingItems: 0, issues: 0 });
      let undeliverable = 0, pendingItems = 0, issues = 0;
      for (const item of items) {
        const userId = recipientId(item.owner);
        if (userId === null) {
          if (!teamDue) continue;
          undeliverable++;
        } else {
          if (sent.has(userId) || !(personalDue.has(userId) || (teamDue && !overrides.has(userId)))) continue;
          const entry = counts.get(userId) ?? { pendingItems: 0, issues: 0 };
          entry.pendingItems++;
          entry.issues += item.issues.length;
          counts.set(userId, entry);
        }
        pendingItems++;
        issues += item.issues.length;
      }
      const notifiedUsers = [...counts.values()].filter(entry => entry.pendingItems > 0).length;
      const review = { scheduledDate: day, publishedAt: now, pendingItems, issues, notifiedUsers, undeliverable };
      await tx.weeklyQualityReviewRun.upsert({
        where: { scheduledDate: day }, create: { ...review, teamProcessed: teamDue },
        update: { publishedAt: now, ...(teamDue ? { teamProcessed: true } : {}),
          pendingItems: { increment: pendingItems }, issues: { increment: issues },
          notifiedUsers: { increment: notifiedUsers }, undeliverable: { increment: undeliverable } },
      });
      if (counts.size) await tx.weeklyQualityReviewDigest.createMany({
        data: [...counts].map(([userId, entry]) => ({ ...entry, userId, scheduledDate: day, publishedAt: now })),
      });
      return review;
    });
  }

  async recentDigestsForUser(userId: number, now = new Date()) {
    const latest = await this.db.weeklyQualityReviewDigest.findFirst({
      where: { userId, pendingItems: { gt: 0 }, publishedAt: { gt: new Date(now.getTime() - 7 * dayMs) } },
      orderBy: { scheduledDate: "desc" }, select: { scheduledDate: true, publishedAt: true },
    });
    if (!latest) return [];
    const current = await this.forUser(userId, 1);
    return current.pendingItems ? [{ ...latest, pendingItems: current.pendingItems, issues: current.issues }] : [];
  }

}

export const weeklyQualityReviewService = new WeeklyQualityReviewService();

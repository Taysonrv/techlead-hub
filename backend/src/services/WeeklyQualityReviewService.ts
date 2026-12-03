import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import {
  defaultWeeklyQualitySchedule, indexWeeklyQualityRecipients, isWeeklyQualityTime, nextQualityDate,
  weeklyQualityDays, weeklyQualityTimeZone, weeklyQualityWindow,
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

  async scheduleStatus(includeTeam: boolean, now = new Date()) {
    const [schedule, lastRun] = await Promise.all([
      this.readSchedule(),
      this.db.weeklyQualityReviewRun.findFirst({ orderBy: { scheduledDate: "desc" } }),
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

  async publishIfDue(now = new Date()) {
    const schedule = await this.readSchedule();
    if (!schedule.enabled) return null;
    const { due } = weeklyQualityWindow(now, schedule.time, schedule.days);
    if (!due || await this.db.weeklyQualityReviewRun.findUnique({
      where: { scheduledDate: due }, select: { scheduledDate: true },
    })) return null;

    const [items, recipientId] = await Promise.all([this.quality.weeklyReviewItems(now), this.resolveRecipients()]);
    const digests = new Map<number, { pendingItems: number; issues: number }>();
    let undeliverable = 0;
    let issues = 0;
    for (const item of items) {
      const userId = recipientId(item.owner);
      issues += item.issues.length;
      if (userId === null) {
        undeliverable++;
        continue;
      }
      const digest = digests.get(userId) ?? { pendingItems: 0, issues: 0 };
      digest.pendingItems++;
      digest.issues += item.issues.length;
      digests.set(userId, digest);
    }
    const review = {
      scheduledDate: due, publishedAt: now, pendingItems: items.length, issues, undeliverable, notifiedUsers: digests.size,
    };

    return this.db.$transaction(async transaction => {
      const current = await this.readSchedule(transaction);
      if (!current.enabled || !weeklyQualityWindow(now, current.time, current.days).due) return null;
      // A data é única. Registrar a rodada e seus destinatários na mesma transação
      // permite reprocessar uma falha sem publicar duas vezes em servidores paralelos.
      const claimed = await transaction.weeklyQualityReviewRun.createMany({ data: [review], skipDuplicates: true });
      if (!claimed.count) return null;
      if (digests.size) await transaction.weeklyQualityReviewDigest.createMany({
        data: [...digests].map(([userId, counts]) => ({ scheduledDate: due, userId, ...counts })),
      });
      return review;
    });
  }

  async recentDigestsForUser(userId: number, now = new Date()) {
    const since = new Date(now.getTime() - 7 * dayMs);
    return this.db.weeklyQualityReviewDigest.findMany({
      where: { userId, run: { publishedAt: { gt: since } } },
      orderBy: { scheduledDate: "desc" },
      take: 7,
      select: {
        scheduledDate: true, pendingItems: true, issues: true,
        run: { select: { publishedAt: true } },
      },
    });
  }
}

export const weeklyQualityReviewService = new WeeklyQualityReviewService();

import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import {
  defaultWeeklyQualitySchedule, indexWeeklyQualityRecipients, isWeeklyQualityTime, weeklyQualityTimeZone,
  weeklyQualityWindow, type WeeklyQualityIssue, type WeeklyQualityItem,
} from "../domain/WeeklyQualityRules";
import { canAccessRoutine } from "../middlewares/roleMiddleware";
import { DataQualityService } from "./DataQualityService";

const scheduleKey = "WEEKLY_OPERATIONAL_QUALITY_SCHEDULE";
const pageSize = 25;
const dayMs = 86_400_000;

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

type WeeklyQualitySchedule = { enabled: boolean; time: string };

export class WeeklyQualityReviewService {
  private personalReviewCache?: { expiresAt: number; items: Promise<WeeklyQualityItem[]> };

  constructor(
    private readonly db: typeof prisma = prisma,
    private readonly quality: Pick<DataQualityService, "weeklyReviewItems"> = new DataQualityService(),
  ) {}

  private async readSchedule(db: Pick<Prisma.TransactionClient, "systemSetting"> = this.db): Promise<WeeklyQualitySchedule> {
    const row = await db.systemSetting.findUnique({ where: { key: scheduleKey }, select: { value: true } });
    if (row) {
      try {
        const value = JSON.parse(row.value);
        if (typeof value?.enabled === "boolean" && isWeeklyQualityTime(value.time)) return value;
      } catch {
        // A configuração padrão permite operar mesmo com um registro antigo inválido.
      }
    }
    return defaultWeeklyQualitySchedule;
  }

  async updateSchedule(schedule: WeeklyQualitySchedule, userId: number) {
    const value = JSON.stringify(schedule);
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
    const window = weeklyQualityWindow(now, schedule.time);
    const due = window.due && (!lastRun || lastRun.scheduledDate < window.due) ? window.due : null;
    const nextDate = new Date(due ?? window.next);
    if (lastRun && lastRun.scheduledDate >= nextDate) nextDate.setUTCDate(nextDate.getUTCDate() + 7);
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
    const { due } = weeklyQualityWindow(now, schedule.time);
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
      if (!current.enabled || !weeklyQualityWindow(now, current.time).due) return null;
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

  async latestDigestForUser(userId: number, now = new Date()) {
    const since = new Date(now.getTime() - 7 * dayMs);
    return this.db.weeklyQualityReviewDigest.findFirst({
      where: { userId, run: { publishedAt: { gt: since } } },
      orderBy: { scheduledDate: "desc" },
      select: {
        scheduledDate: true, pendingItems: true, issues: true,
        run: { select: { publishedAt: true } },
      },
    });
  }
}

export const weeklyQualityReviewService = new WeeklyQualityReviewService();

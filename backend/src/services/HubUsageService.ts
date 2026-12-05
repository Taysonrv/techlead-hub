import type { HubUsagePresence } from "@prisma/client";
import ExcelJS from "exceljs";
import { prisma } from "../database/prisma";
import {
  HUB_USAGE_RECENCY_MS,
  hubRoutineLabels,
  planHubUsageSample,
  type HubUsageRange,
  type UsageSample,
} from "../domain/HubUsage";
import { addReportSheet } from "./ReportWorkbookLayout";

type UsageIdentity = { userId: number; sessionId: number; clientType: string };

function platform(clientType: string) {
  return clientType === "DESKTOP" ? "Desktop" : "Web";
}

export async function recordHubUsage(identity: UsageIdentity, sample: UsageSample) {
  const { userId, sessionId, clientType } = identity;
  const { trackerId, sequence, routine } = sample;
  const recordedClientType = clientType === "DESKTOP" ? "DESKTOP" : "WEB";
  await prisma.$transaction(async tx => {
    if (routine) {
      await tx.hubUsagePresence.createMany({
        data: { userId, sessionId, trackerId, sequence: 0, observedAt: new Date() },
        skipDuplicates: true,
      });
    }
    // A única presença por usuário também serializa sinais de abas e dispositivos diferentes.
    const [previous] = await tx.$queryRaw<HubUsagePresence[]>`
      SELECT * FROM "HubUsagePresence" WHERE "userId" = ${userId} FOR UPDATE
    `;
    if (!previous) return;

    const observedAt = new Date();
    const slices = planHubUsageSample(previous, { ...sample, sessionId }, observedAt);
    if (!slices) return;

    for (const { day, routine, start, end } of slices) {
      const elapsed = +end - +start;
      await tx.$executeRaw`
        INSERT INTO "HubUsageDaily"
          ("userId", "workDay", "routine", "clientType", "firstSeenAt", "lastSeenAt", "activeMilliseconds")
        VALUES (${userId}, ${day}::date, ${routine}, ${recordedClientType}, ${start}, ${end}, ${elapsed})
        ON CONFLICT ("userId", "workDay", "routine", "clientType") DO UPDATE
        SET "firstSeenAt" = LEAST("HubUsageDaily"."firstSeenAt", EXCLUDED."firstSeenAt"),
            "lastSeenAt" = GREATEST("HubUsageDaily"."lastSeenAt", EXCLUDED."lastSeenAt"),
            "activeMilliseconds" = "HubUsageDaily"."activeMilliseconds" + EXCLUDED."activeMilliseconds"
      `;
    }
    await tx.hubUsagePresence.update({ where: { userId }, data: { trackerId, sequence, routine, sessionId, observedAt } });
  });
}

const usageUser = { id: true, name: true, username: true } as const;

async function loadUsageHistory({ from, to, userId }: HubUsageRange) {
  const records = await prisma.hubUsageDaily.findMany({
    where: { userId, workDay: { gte: new Date(from), lte: new Date(to) } },
    select: {
      workDay: true, routine: true, clientType: true, firstSeenAt: true, lastSeenAt: true,
      activeMilliseconds: true, user: { select: usageUser },
    },
    orderBy: [{ workDay: "desc" }, { firstSeenAt: "asc" }],
  });
  return records.map(record => ({
    ...record,
    workDay: record.workDay.toISOString().slice(0, 10),
    routine: hubRoutineLabels[record.routine] ?? record.routine,
    clientType: platform(record.clientType),
  }));
}

function summarizeUsers(records: Awaited<ReturnType<typeof loadUsageHistory>>) {
  const groups = new Map<number, {
    user: (typeof records)[number]["user"];
    days: Set<string>;
    routines: Set<string>;
    firstSeenAt: Date;
    lastSeenAt: Date;
    activeMilliseconds: number;
  }>();
  for (const record of records) {
    const group = groups.get(record.user.id) ?? {
      user: record.user, days: new Set<string>(), routines: new Set<string>(),
      firstSeenAt: record.firstSeenAt, lastSeenAt: record.lastSeenAt, activeMilliseconds: 0,
    };
    group.days.add(record.workDay);
    group.routines.add(record.routine);
    group.activeMilliseconds += record.activeMilliseconds;
    if (record.firstSeenAt < group.firstSeenAt) group.firstSeenAt = record.firstSeenAt;
    if (record.lastSeenAt > group.lastSeenAt) group.lastSeenAt = record.lastSeenAt;
    groups.set(record.user.id, group);
  }
  return Array.from(groups.values(), group => ({
    ...group,
    days: group.days.size,
    routines: group.routines.size,
  })).sort((a, b) => b.activeMilliseconds - a.activeMilliseconds || a.user.name.localeCompare(b.user.name, "pt-BR"));
}

export async function getHubUsageReport(range: HubUsageRange) {
  const now = new Date();
  const [users, current, history, firstRecord] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ approvalStatus: "APPROVED" }, { hubUsageDays: { some: {} } }] },
      select: usageUser, orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.hubUsagePresence.findMany({
      where: {
        userId: range.userId,
        routine: { not: null },
        observedAt: { gte: new Date(+now - HUB_USAGE_RECENCY_MS) },
        session: { revokedAt: null, expiresAt: { gt: now } },
        user: { active: true, approvalStatus: "APPROVED" },
      },
      select: { routine: true, observedAt: true, user: { select: usageUser }, session: { select: { clientType: true } } },
      orderBy: { observedAt: "desc" },
    }),
    loadUsageHistory(range),
    prisma.hubUsageDaily.findFirst({ orderBy: { workDay: "asc" }, select: { workDay: true } }),
  ]);
  const activity = summarizeUsers(history);
  return {
    users,
    current: current.map(({ routine, observedAt, user, session }) => ({
      routine: routine ? hubRoutineLabels[routine] ?? routine : "",
      observedAt, user, platform: platform(session.clientType),
    })),
    activity,
    details: range.userId ? history : [],
    trackingSince: firstRecord?.workDay.toISOString().slice(0, 10) ?? null,
  };
}

const formatBrasilia = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "medium",
});

function formatDay(day: string) {
  return day.split("-").reverse().join("/");
}

export async function createHubUsageWorkbook(range: HubUsageRange) {
  const history = await loadUsageHistory(range);
  const activity = summarizeUsers(history);
  const book = new ExcelJS.Workbook();
  const context = `Uso do Hub · ${formatDay(range.from)} a ${formatDay(range.to)} · Horário de Brasília · Tempo ativo estimado`;
  const summary = addReportSheet(book, {
    name: "Resumo por usuário", context,
    headings: ["Usuário", "Login", "Dias de uso", "Tempo ativo", "Rotinas distintas", "Primeiro registro", "Último registro"],
    rows: activity.map(row => [
      row.user.name, row.user.username, row.days, row.activeMilliseconds / 86_400_000, row.routines,
      formatBrasilia.format(row.firstSeenAt), formatBrasilia.format(row.lastSeenAt),
    ]),
  });
  const details = addReportSheet(book, {
    name: "Uso por dia e rotina", context,
    headings: ["Dia", "Usuário", "Login", "Rotina", "Acesso", "Tempo ativo", "Primeiro registro", "Último registro"],
    rows: history.map(row => [
      formatDay(row.workDay), row.user.name, row.user.username, row.routine, row.clientType, row.activeMilliseconds / 86_400_000,
      formatBrasilia.format(row.firstSeenAt), formatBrasilia.format(row.lastSeenAt),
    ]),
  });
  summary.getColumn(4).numFmt = "[h]:mm:ss";
  details.getColumn(6).numFmt = "[h]:mm:ss";
  return Buffer.from(await book.xlsx.writeBuffer());
}

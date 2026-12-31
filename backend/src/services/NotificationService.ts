import { deliveryScope } from "../domain/AzureDelivery";
import { coordinationDayKey } from "../domain/CoordinationPeriod";
import { Prisma } from "@prisma/client";
import { filterKnownProblemsToScope } from "./KnownProblemScopeService";
import { scopedAzureNotificationWhere, scopedAzureWhere, movideskDashboardScope, implementationLinkQuery, supportCreatorNames } from "../domain/OperationalScope";
import { canAccessRoutine } from "../middlewares/roleMiddleware";
import { weeklyQualityReviewService } from "./WeeklyQualityReviewService";
import {
  prisma,
} from "../database/prisma";

import { slaQueueNotifications, solutionSlaQueue } from "./SolutionSlaAlertService";

export type AppNotification = {
  key: string;
  kind: "SIMER_VERSION" | "AZURE_COMPLETED" | "AZURE_UPDATED" | "CHAT_MENTION" | "USER_ONLINE" | "OPERATION_ALERT" | "KNOWN_PROBLEM" | "MEETING_REMINDER" | "TEAM_ACTION";
  title: string;
  message: string;
  occurredAt: Date;
  path: string;
  workItemId?: number;
  meetingId?: number;
  read?: boolean;
};

export type NotificationPreferences = {
  appVersion: boolean;
  simerVersion: boolean;
  azureCompleted: boolean;
  azureUpdated: boolean;
  desktopAlerts: boolean;
};

const DEFAULT_PREFERENCES: NotificationPreferences = {
  appVersion: true,
  simerVersion: true,
  azureCompleted: true,
  azureUpdated: true,
  desktopAlerts: true,
};

const TERMINAL_STATES = [
  "Concluído",
  "Concluido",
  "Closed",
  "Done",
  "Resolved",
];

export class NotificationService {
  private async mentions(userId:number,username:string,since:Date) {
    const chatMentions = await prisma.chatMessage.findMany({
          where: {
            deletedAt: null,
            authorId: { not: userId },
            createdAt: { gte: since },
            content: {
              contains: `@${username}`,
              mode: "insensitive",
            },
            channel: {
              members: {
                some: { userId },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 30,
          select: {
            id: true,
            content: true,
            createdAt: true,
            channelId: true,
            channel: { select: { name: true } },
            author: { select: { name: true } },
          },
        });
    const mentionNotifications = chatMentions.map((item) => ({
      key: `chat-mention:${item.id}`,
      kind: "CHAT_MENTION" as const,
      title: `Menção em ${item.channel.name}`,
      message: `${item.author.name}: ${item.content.slice(0, 180)}`,
      occurredAt: item.createdAt,
      path: `/chat?channel=${item.channelId}`,
    }));

    return mentionNotifications;
  }
  public async personalEvents(userId:number) {
    const user = await prisma.user.findUniqueOrThrow({where:{id:userId},select:{username:true}});
    const [meetings,mentions] = await Promise.all([this.meetingNotificationsForUser(userId),
      this.mentions(userId,user.username,new Date(Date.now()-30*86400000))]);
    return [...meetings,...mentions];
  }

  public async meetingNotificationsForUser(userId: number): Promise<AppNotification[]> {
    const now = new Date();
    const recent = new Date(now.getTime() - 10 * 60_000);
    const soon = new Date(now.getTime() + 30 * 60_000);

    const meetings = await prisma.calendarMeeting.findMany({
      where: {
        status: "SCHEDULED",
        AND: [
          {
            OR: [
              { createdById: userId },
              { participants: { some: { userId } } },
            ],
          },
          {
            OR: [
              { createdAt: { gte: recent } },
              { startAt: { gte: recent, lte: soon } },
            ],
          },
        ],
      },
      orderBy: { startAt: "asc" },
      take: 50,
      include: {
        createdBy: { select: { name: true } },
      },
    });

    const notifications: AppNotification[] = [];
    for (const meeting of meetings) {
      const startAt = meeting.startAt;
      const startIso = startAt.toISOString();
      const reminderMinutes = [5,10,15,30].includes(meeting.reminderMinutes) ? meeting.reminderMinutes : 15;
      const reminderAt = new Date(startAt.getTime() - reminderMinutes * 60_000);
      const timeLabel = new Intl.DateTimeFormat("pt-BR", {
        timeZone: meeting.timezone || "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      }).format(startAt);

      if (meeting.createdAt >= recent && now < reminderAt) {
        notifications.push({
          key: `meeting:scheduled:${meeting.id}:${meeting.createdAt.toISOString()}`,
          kind: "MEETING_REMINDER",
          title: "Reunião agendada",
          message: `${meeting.title} · ${timeLabel}`,
          occurredAt: meeting.createdAt,
          path: `/?meeting=${meeting.id}`,
          meetingId: meeting.id,
        });
      }

      if (now >= reminderAt && now < startAt) {
        const minutes = Math.max(1, Math.ceil((startAt.getTime() - now.getTime()) / 60_000));
        const effectiveOccurredAt = meeting.createdAt > reminderAt ? meeting.createdAt : reminderAt;
        notifications.push({
          key: `meeting:reminder:${meeting.id}:${startIso}`,
          kind: "MEETING_REMINDER",
          title: `Reunião em ${minutes} min`,
          message: `${meeting.title} · lembrete configurado: ${reminderMinutes} min · ${timeLabel} · Organizador: ${meeting.createdBy.name}`,
          occurredAt: effectiveOccurredAt,
          path: `/?meeting=${meeting.id}`,
          meetingId: meeting.id,
        });
      }

      if (now >= startAt && now.getTime() - startAt.getTime() < 10 * 60_000) {
        notifications.push({
          key: `meeting:start:${meeting.id}:${startIso}`,
          kind: "MEETING_REMINDER",
          title: "Reunião começando agora",
          message: `${meeting.title} · ${timeLabel} · Organizador: ${meeting.createdBy.name}`,
          occurredAt: startAt,
          path: `/?meeting=${meeting.id}`,
          meetingId: meeting.id,
        });
      }
    }

    return notifications
      .sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime())
      .slice(0, 30);
  }

  public async teamActionNotificationsForUser(userId: number, userName: string): Promise<AppNotification[]> {
    const normalizedName = userName.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
    if (!normalizedName) return [];
    const now = new Date();
    const meetings = await prisma.teamResultsMeeting.findMany({
      orderBy: { meetingDate: "desc" }, take: 40,
      select: { meetingDate: true, actions: true, updatedAt: true },
    });
    const latest = new Map<string, { description: string; due: string; status: string; updatedAt: Date; date: string }>();
    for (const meeting of meetings) {
      const actions = Array.isArray(meeting.actions) ? meeting.actions : [];
      for (const raw of actions) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const action = raw as Record<string, unknown>;
        if (typeof action.id !== "string" || typeof action.owner !== "string" || typeof action.description !== "string" || typeof action.due !== "string" || typeof action.status !== "string") continue;
        const assigned = action.owner.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
        if (assigned !== normalizedName || latest.has(action.id)) continue;
        latest.set(action.id, { description: action.description, due: action.due, status: action.status, updatedAt: meeting.updatedAt, date: meeting.meetingDate.toISOString().slice(0, 10) });
      }
    }
    const notifications: AppNotification[] = [];
    for (const [id, action] of latest) {
      if (action.status === "done" || !/^\d{4}-\d{2}-\d{2}$/.test(action.due)) continue;
      const due = new Date(action.due + "T23:59:59.999Z");
      if (!Number.isFinite(due.getTime())) continue;
      const days = Math.ceil((due.getTime() - now.getTime()) / 86_400_000);
      const reminder = days < 0 ? "Compromisso atrasado" : days <= 2 ? "Prazo do compromisso próximo" : "Novo compromisso atribuído";
      const message = action.description.slice(0, 240) + " · Prazo: " + action.due.split("-").reverse().join("/");
      notifications.push({
        key: "team-action:" + id + ":" + (days <= 2 ? "due:" + action.due : "assigned:" + action.updatedAt.toISOString()),
        kind: "TEAM_ACTION", title: reminder, message,
        occurredAt: days <= 2 ? new Date(Math.max(action.updatedAt.getTime(), due.getTime() - 2 * 86_400_000)) : action.updatedAt,
        path: "/visao-operacional/indicadores?secao=operacao&meeting=" + action.date,
      });
    }
    return notifications.slice(0, 30);
  }

  public async listForUser(
    userId: number,
  ) {
    const user =
      await prisma.user.findUnique({
        where: { id: userId },
        select: {
          name: true,
          movideskOwnerName: true,
          email: true,
          username: true,
          role: true,
          permissions: true,
        },
      });

    if (!user) {
      return {
        notifications: [],
        preferences: DEFAULT_PREFERENCES,
      };
    }

    const since = new Date();
    since.setDate(since.getDate() - 45);

    const identityName = { in: [...new Set([user.name, ...supportCreatorNames(user.name)])], mode: "insensitive" as const };

    const relatedTickets =
      await prisma.ticket.findMany({
        where: {
          AND: [
            { OR: [movideskDashboardScope(), movideskDashboardScope("implementation")] },
            {
              owner: identityName,
            },
            { isDeleted: false },
            { baseStatus: { in: ["New", "InAttendance", "Stopped"] } },
          ],
        },
        select: {
          client: true, createdDate: true,
          taskNumber: true,
          movideskId: true,
          subject: true,
          dueDate: true,
          lastUpdate: true,
        },
      });

    const taskIds = relatedTickets
      .map((ticket) => ticket.taskNumber)
      .filter((value): value is number => value !== null);

    const movideskIds = relatedTickets
      .map((ticket) => ticket.movideskId)
      .filter((value): value is number => value !== null);

    const followedRows = await prisma.$queryRaw<Array<{ workItemId: number; followedAt: Date; lastSeenRevision: number | null }>>`
      SELECT "workItemId", "followedAt", "lastSeenRevision" FROM "AzureWorkItemFollow"
      WHERE "userId" = ${userId}
    `;
    const followingById = new Map(followedRows.map(row => [row.workItemId, row.followedAt]));

    const identities = [
      ...(followedRows.length ? [{ id: { in: followedRows.map(row => row.workItemId) } }] : []),
      { createdByName: identityName },
      { assignedToName: identityName },
      ...(user.email
        ? [
            {
              createdByEmail: {
                equals: user.email,
                mode: "insensitive" as const,
              },
            },
            {
              assignedToEmail: {
                equals: user.email,
                mode: "insensitive" as const,
              },
            },
          ]
        : []),
      ...(taskIds.length > 0
        ? [{ id: { in: taskIds } }]
        : []),
      ...(movideskIds.length > 0
        ? [{ movideskTicket: { in: movideskIds } }]
        : []),
      ...movideskIds.map((id) => ({
        participantMovideskTickets: { contains: `,${id},` },
      })),
    ];

    const [workItems, versions, chatMentions, rawKnownProblems, meetingNotifications] =
      await Promise.all([
        prisma.azureWorkItem.findMany({
          where: scopedAzureNotificationWhere({
            AND: [
              { OR: identities },
              {
                azureChangedAt: {
                  gte: since,
                },
              },
            ],
          }),
          orderBy: {
            azureChangedAt: "desc",
          },
          take: 40,
          select: {
            id: true,
            workItemType: true, iterationPath:true, client:true, azureCreatedAt:true,
            title: true,
            state: true,
            azureChangedAt: true,
            updatedAt: true,
          },
        }),
        prisma.azureWorkItem.findMany({
          where: scopedAzureWhere({ deliveredVersion: { not: null } }),
          orderBy: { azureChangedAt: "desc" },
          select: {
            deliveredVersion: true,
            azureChangedAt: true,
            updatedAt: true,
          },
        }),
        this.mentions(userId,user.username,since),
        prisma.$queryRaw<Array<{ id: number; title: string; updatedAt: Date; client: string | null; movideskTicket: string | null; azureWorkItem: string | null }>>`
          SELECT "id", "title", "updatedAt", "client", "movideskTicket", "azureWorkItem"
          FROM "KnownProblem"
          WHERE "archived" = FALSE AND ("sourceTaskId" IS NULL OR "reviewedAt" IS NOT NULL) AND "updatedAt" >= ${since}
          ORDER BY "updatedAt" DESC
          LIMIT 30
        `,
        this.meetingNotificationsForUser(userId),
      ]);

    const followedItems = followedRows.length ? await prisma.azureWorkItem.findMany({
      where: scopedAzureWhere({ id: { in: followedRows.map(row => row.workItemId) }, azureChangedAt: { gte: since } }),
      select: { id: true, workItemType: true, iterationPath:true, title: true, state: true, revision: true, azureChangedAt: true },
      take: 200,
    }) : [];
    const followStart = new Map(followedRows.map(row => [row.workItemId, row]));
    const followedNotifications = followedItems.flatMap(item => {
      const preference = followStart.get(item.id);
      const changed = item.azureChangedAt;
      if (!preference || !changed || changed <= preference.followedAt ||
          (item.revision ?? 0) <= (preference.lastSeenRevision ?? 0)) return [];
      const terminal = TERMINAL_STATES.some(state => state.toLowerCase() === item.state.trim().toLowerCase());
      return [{
        key: `azure-follow:${item.id}:rev:${item.revision ?? changed.toISOString()}`,
        kind: terminal ? "AZURE_COMPLETED" as const : "AZURE_UPDATED" as const,
        title: terminal ? "Task seguida concluída" : "Task seguida atualizada",
        message: [`#${item.id}`,item.title,item.state,deliveryScope(item)].filter(Boolean).join(" · "),
        occurredAt: changed,
        path: `${this.routeForType(item.workItemType)}?task=${item.id}`,
        workItemId: item.id,
      }];
    });

    const knownProblems = canAccessRoutine(user,"known-problems") ? await filterKnownProblemsToScope(rawKnownProblems) : [];

    const itemNotifications = workItems.filter(item => !followStart.has(item.id)).map((item) => {
      const completed = TERMINAL_STATES.some(
        (state) => state.toLocaleLowerCase("pt-BR") ===
          item.state.trim().toLocaleLowerCase("pt-BR"),
      );
      const route = this.routeForType(item.workItemType);
      const occurredAt = item.azureChangedAt ?? item.updatedAt;

      return {
        key: `azure:${item.id}:${item.state}:${occurredAt.toISOString()}`,
        kind: completed ? "AZURE_COMPLETED" : "AZURE_UPDATED",
        title: completed
          ? `${item.workItemType} concluída`
          : `${item.workItemType} atualizada`,
        message: [`#${item.id}`,item.title,deliveryScope(item)].filter(Boolean).join(" · "),
        occurredAt,
        path: `${route}?task=${item.id}${implementationLinkQuery(item.client,item.azureCreatedAt)}`,
        workItemId: item.id,
      } satisfies AppNotification;
    });

    /*
     * Uma versão do SIMER é um evento de release, não um evento da Tarefa.
     * deliveredVersion pode conter mais de uma versão (ex.: "7.17.44-rc, 7.16.89-lts").
     * Consolidamos cada release individualmente e usamos a primeira ocorrência
     * sincronizada como data do lançamento observado. Alterações posteriores em
     * outras Tarefas da mesma versão não criam novas notificações.
     */
    const versionPattern = /\\b\\d+\\.\\d+(?:\\.\\d+)?(?:[-_.]?(?:rc|lte|lts|develop)(?:[-_.]?\\d+)?)?\\b/gi;
    const firstSeenByVersion = new Map<string, Date>();
    for (const item of versions) {
      const raw = item.deliveredVersion?.trim();
      if (!raw) continue;
      const matches = raw.match(versionPattern) ?? [raw];
      const observedAt = item.azureChangedAt ?? item.updatedAt;
      for (const candidate of matches) {
        const version = candidate.trim().toLocaleLowerCase("pt-BR");
        const current = firstSeenByVersion.get(version);
        if (!current || observedAt < current) firstSeenByVersion.set(version, observedAt);
      }
    }

    const versionNotifications = [...firstSeenByVersion.entries()]
      .filter(([, firstSeenAt]) => firstSeenAt >= since)
      .sort((left, right) => right[1].getTime() - left[1].getTime())
      .slice(0, 8)
      .map(([version, occurredAt]) => ({
        key: `simer-version:${version}`,
        kind: "SIMER_VERSION" as const,
        title: "Nova versão do SIMER",
        message: `Versão ${version} identificada pela primeira vez nas entregas.`,
        occurredAt,
        path: `/versoes?versao=${encodeURIComponent(version)}`,
      } satisfies AppNotification));

    const mentionNotifications = chatMentions;
    const knownProblemNotifications: AppNotification[] = knownProblems.map((item) => ({
      key: `known-problem:${item.id}:${item.updatedAt.toISOString()}`,
      kind: "KNOWN_PROBLEM",
      title: "Problema conhecido atualizado",
      message: item.title,
      occurredAt: item.updatedAt,
      path: `/problemas-conhecidos?problem=${item.id}`,
    }));

    const now = new Date();
    const hasSlaQueue = canAccessRoutine(user, "attention");
    const staleBefore = new Date(now.getTime() - 72 * 60 * 60 * 1_000);
    const operationalAlerts: AppNotification[] = relatedTickets.flatMap((ticket) => {
      const alerts: AppNotification[] = [];
      if ((!hasSlaQueue || implementationLinkQuery(ticket.client, ticket.createdDate)) && ticket.dueDate && ticket.dueDate < now) {
        alerts.push({
          key: `operation:overdue:${ticket.movideskId}:${ticket.dueDate.toISOString().slice(0, 10)}`,
          kind: "OPERATION_ALERT",
          title: "Prazo vencido na sua operação",
          message: `#${ticket.movideskId} · ${ticket.subject}`,
          occurredAt: ticket.dueDate,
          path: `/tickets?movidesk=${ticket.movideskId}${implementationLinkQuery(ticket.client,ticket.createdDate)}`,
        });
      }
      if (ticket.lastUpdate && ticket.lastUpdate < staleBefore) {
        const occurredAt = ticket.lastUpdate;
        alerts.push({
          key: `operation:stale:${ticket.movideskId}:${occurredAt.toISOString().slice(0, 10)}`,
          kind: "OPERATION_ALERT",
          title: "Atendimento sem movimento há 72h",
          message: `#${ticket.movideskId} · ${ticket.subject}`,
          occurredAt,
          path: `/tickets?movidesk=${ticket.movideskId}${implementationLinkQuery(ticket.client,ticket.createdDate)}`,
        });
      }
      return alerts;
    });

    // Apenas entradas reais (não heartbeats); limitado às últimas 24h.
    const onlineEvents = await prisma.$queryRaw<Array<{
      id: bigint; userId: number; occurredAt: Date; name: string;
    }>>`
      SELECT e."id", e."userId", e."occurredAt", u."name"
      FROM "ChatOnlineEvent" e JOIN "User" u ON u."id" = e."userId"
      WHERE e."userId" <> ${userId}
        AND e."occurredAt" >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
        AND u."active" = TRUE AND u."approvalStatus" = 'APPROVED'
      ORDER BY e."occurredAt" DESC LIMIT 30
    `;
    const onlineNotifications: AppNotification[] = onlineEvents.filter((event,i,list)=>list.findIndex(e=>e.userId===event.userId && coordinationDayKey(e.occurredAt)===coordinationDayKey(event.occurredAt))===i).map((event) => ({
      key: `user-online:${event.userId}:${coordinationDayKey(event.occurredAt)}`,
      kind: "USER_ONLINE",
      title: "Usuário entrou online",
      message: `${event.name} está online no TechLead Hub.`,
      occurredAt: event.occurredAt,
      path: "/chat",
    }));

    const [preferences, teamActionNotifications, reviewDigests, slaAlerts] = await Promise.all([
      this.preferences(userId),
      this.teamActionNotificationsForUser(userId, user.name),
      canAccessRoutine(user, "data-quality") ? weeklyQualityReviewService.recentDigestsForUser(userId) : [],
      hasSlaQueue ? solutionSlaQueue(user, now).then(slaQueueNotifications) : [],
    ]);
    const regularNotifications = [...teamActionNotifications, ...onlineNotifications, ...meetingNotifications, ...knownProblemNotifications, ...operationalAlerts, ...mentionNotifications, ...itemNotifications, ...followedNotifications, ...versionNotifications]
      .filter((item) =>
        item.kind === "USER_ONLINE" || item.kind === "CHAT_MENTION" || item.kind === "OPERATION_ALERT" || item.kind === "KNOWN_PROBLEM" || item.kind === "MEETING_REMINDER" || item.kind === "TEAM_ACTION"
          ? true
          : item.kind === "SIMER_VERSION"
          ? preferences.simerVersion
          : item.kind === "AZURE_COMPLETED"
            ? preferences.azureCompleted
            : preferences.azureUpdated,
      )
      .sort((left, right) =>
        right.occurredAt.getTime() - left.occurredAt.getTime(),
      )
      .slice(0, 50 - reviewDigests.length - slaAlerts.length);

    const notifications = [...slaAlerts, ...regularNotifications];
    for (const digest of reviewDigests) {
      const date = digest.scheduledDate.toISOString().slice(0, 10);
      notifications.push({
        key: `weekly-quality:${date}`,
        kind: "OPERATION_ALERT",
        title: "Revisão de pendências · Qualidade Operacional",
        message: `Lembrete de ${date.split("-").reverse().join("/")}. Sua fila atual tem ${digest.pendingItems} registro(s) e ${digest.issues} pendência(s).`,
        occurredAt: digest.publishedAt,
        path: "/pendencias-riscos/qualidade?review=mine",
      });
    }
    if (reviewDigests.length || slaAlerts.length) notifications.sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime());

    return { notifications: await this.withReadState(userId, notifications), preferences };
  }

  public async withReadState(userId: number, notifications: AppNotification[]) {
    // Read status is needed only for the items sent to the client. Avoid
    // loading a user's entire read-key history on every notification poll.
    const readRows = notifications.length ? await prisma.$queryRaw<Array<{
      notificationKey: string;
    }>>(Prisma.sql`
      SELECT "notificationKey"
      FROM "AppNotificationRead"
      WHERE "userId" = ${userId}
        AND "notificationKey" IN (${Prisma.join(notifications.map((item) => item.key))})
    `) : [];
    const readKeys = new Set(readRows.map((row) => row.notificationKey));
    return notifications.map((item) => ({ ...item, read: readKeys.has(item.key) }));

  }

  public async markRead(userId: number, keys: string[]) {
    const validKeys = [...new Set(keys
      .map((key) => key.trim())
      .filter((key) => key.length > 0 && key.length <= 500))]
      .slice(0, 100);

    if (validKeys.length) await prisma.$executeRaw(Prisma.sql`
      INSERT INTO "AppNotificationRead" ("userId", "notificationKey", "readAt")
      VALUES ${Prisma.join(validKeys.map(key=>Prisma.sql`(${userId}, ${key}, CURRENT_TIMESTAMP)`))}
      ON CONFLICT ("userId", "notificationKey")
      DO UPDATE SET "readAt" = CURRENT_TIMESTAMP
    `);

    return validKeys.length;
  }

  public async preferences(userId: number): Promise<NotificationPreferences> {
    const rows = await prisma.$queryRaw<NotificationPreferences[]>`
      SELECT "appVersion", "simerVersion", "azureCompleted",
             "azureUpdated", "desktopAlerts"
      FROM "NotificationPreference"
      WHERE "userId" = ${userId}
    `;
    return rows[0] ?? DEFAULT_PREFERENCES;
  }

  public async savePreferences(
    userId: number,
    input: NotificationPreferences,
  ) {
    await prisma.$executeRaw`
      INSERT INTO "NotificationPreference"
        ("userId", "appVersion", "simerVersion", "azureCompleted",
         "azureUpdated", "desktopAlerts", "updatedAt")
      VALUES
        (${userId}, ${input.appVersion}, ${input.simerVersion},
         ${input.azureCompleted}, ${input.azureUpdated},
         ${input.desktopAlerts}, CURRENT_TIMESTAMP)
      ON CONFLICT ("userId") DO UPDATE SET
        "appVersion" = EXCLUDED."appVersion",
        "simerVersion" = EXCLUDED."simerVersion",
        "azureCompleted" = EXCLUDED."azureCompleted",
        "azureUpdated" = EXCLUDED."azureUpdated",
        "desktopAlerts" = EXCLUDED."desktopAlerts",
        "updatedAt" = CURRENT_TIMESTAMP
    `;
    return input;
  }

  private routeForType(type: string) {
    const normalized = type.trim().toLocaleLowerCase("pt-BR");
    if (normalized.includes("apoio")) return "/apoios";
    if (normalized.includes("evolu")) return "/evolucoes";
    return "/correcoes";
  }
}

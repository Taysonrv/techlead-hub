import { prisma } from "../database/prisma";
import { scopedTicketWhere, supportCreatorNames } from "../domain/OperationalScope";
import { slaAlertLabels, solutionSlaSignals, type SlaBand } from "../domain/SolutionSlaAlerts";
import type { AppNotification } from "./NotificationService";
import type { AuthenticatedUserRole } from "../middlewares/authMiddleware";

type Viewer = { role: AuthenticatedUserRole; name: string; movideskOwnerName: string | null };
export function slaQueueOwner(viewer: Viewer) {
  if (viewer.role === "ADMIN" || viewer.role === "COORDENADOR") return {};
  const owner = viewer.movideskOwnerName?.trim() || viewer.name.trim();
  return { owner: { in: owner ? [owner, ...supportCreatorNames(owner)] : [], mode: "insensitive" as const } };
}

export async function solutionSlaQueue(viewer: Viewer, now = new Date()) {
  const soon = new Date(+now + 8 * 3_600_000);
  const rows = await prisma.ticket.findMany({
    where: scopedTicketWhere({
      ...slaQueueOwner(viewer),
      AND: [
        { OR: [{ baseStatus: { in: ["New", "InAttendance"] } }, { baseStatus: null }] },
        { OR: [{ slaPaused: null }, { slaPaused: false }] },
        { OR: [{ slaSolutionDueDate: { lte: soon } }, { slaSolutionDueDate: null, dueDate: { lte: soon } },
          { ownerTeam: { contains: "N1", mode: "insensitive" } }] },
      ],
    }),
    select: {
      movideskId: true, subject: true, client: true, owner: true, ownerTeam: true, createdDate: true, reopenedDate: true,
      category: true, status: true, baseStatus: true, justification: true, slaPaused: true, dueDate: true, slaSolutionDueDate: true,
      ownerHistories: { select: { ownerTeam: true, changedDate: true }, orderBy: { changedDate: "asc" } },
    },
  });
  const items = rows.flatMap(ticket => {
    const signals = solutionSlaSignals(ticket, now);
    if (!signals.length) return [];
    const { movideskId, client, owner, subject } = ticket;
    return [{ movideskId, client, owner, subject, deadline: ticket.slaSolutionDueDate ?? ticket.dueDate, signals }];
  });
  const order: SlaBand[] = ["critical", "overdue", "warning", "handoff"];
  items.sort((a, b) => order.indexOf(a.signals[0]!.band) - order.indexOf(b.signals[0]!.band) ||
    +a.signals[0]!.since - +b.signals[0]!.since || a.movideskId - b.movideskId);
  return { items, scope: viewer.role === "ANALISTA" ? "mine" : "team", checkedAt: now };
}

export function slaQueueNotifications(queue: Awaited<ReturnType<typeof solutionSlaQueue>>): AppNotification[] {
  const notifications: AppNotification[] = [];
  for (const band of Object.keys(slaAlertLabels) as SlaBand[]) {
    const entries = queue.items.flatMap(item => {
      const signal = item.signals.find(s => s.band === band);
      return signal ? [{ item, since: signal.since }] : [];
    });
    if (!entries.length) continue;
    const latest = entries.reduce((a, b) => +a.since > +b.since || (+a.since === +b.since && a.item.movideskId > b.item.movideskId) ? a : b);
    const first = entries[0]!.item;
    notifications.push({
      key: `solution-sla:${queue.scope}:${band}:${latest.item.movideskId}:${latest.since.toISOString()}`,
      kind: "OPERATION_ALERT", title: slaAlertLabels[band],
      message: `${entries.length} atendimento(s) ${queue.scope === "mine" ? "com você" : "na equipe"} · #${first.movideskId} · ${first.subject}`,
      occurredAt: latest.since, path: `/pendencias-riscos?fila=sla&alerta=${band}`,
    });
  }
  return notifications;
}

import { isOperationalTicketOpen, isTerminalWorkItemState, normalizeOperationalText } from "./OperationalLifecycleRules";
import { resolveSimerClient, resolveSupportCreator } from "./OperationalScope";

type TicketState = { status: string; baseStatus: string | null; justification?: string | null };
type StatusChange = { status: string; changedDate: Date | null };
type OwnerChange = { ownerName: string | null; changedDate: Date | null };

const closed = /^(resolvid[oa]|fechad[oa]|encerrad[oa]|concluid[oa]|resolved|closed|done|completed)(\b|$)/;
const cancelled = /^(cancelad[oa]|canceled|cancelled|removid[oa]|removed|descartad[oa]|excluid[oa]|deleted|rejected|duplicad[oa]|duplicate)(\b|$)/;
const waitingForCustomer = /^aguardando (?:o |a )?(?:retorno do cliente|resposta do cliente|validacao do cliente)$/;
const waitingForVersion = /^aguardando (?:validar|validacao (?:de|da)) versao(?: entregue)?$/;
const norm = normalizeOperationalText;

export function qualityTicketFinalized(ticket: TicketState) {
  return !cancelled.test(norm(ticket.status)) && !cancelled.test(norm(ticket.baseStatus))
    && (closed.test(norm(ticket.status)) || closed.test(norm(ticket.baseStatus)));
}

export function qualityTicketOpen(ticket: TicketState) {
  return !qualityTicketFinalized(ticket) && !cancelled.test(norm(ticket.status))
    && !cancelled.test(norm(ticket.baseStatus)) && isOperationalTicketOpen(ticket);
}

export function hasQualityField(value: string | null | undefined, field: "cause" | "category" | "reason" | "service") {
  const text = norm(value);
  const emptyLabels = { cause: "sem causa", category: "sem categoria", reason: "sem motivo", service: "sem servico" };
  return Boolean(text && !["nao informado", "nao informada", "-", "—", emptyLabels[field]].includes(text));
}

export function isQualitySupportTask(item: { workItemType: string }) {
  return norm(item.workItemType) === "apoio";
}

function taskStateLabel(state: string | null | undefined) {
  return norm(state).replace(/^\d+\s*[-–—.:)]\s*/, "");
}

export function qualityTaskCompleted(state: string) {
  const label = taskStateLabel(state);
  return !cancelled.test(label) && (isTerminalWorkItemState(label) || closed.test(label));
}

export function qualityTaskActive(state: string) {
  const label = taskStateLabel(state);
  return Boolean(label) && !cancelled.test(label) && !qualityTaskCompleted(label);
}

export function linkedTaskIsActive(
  ticket: { taskNumber: number | null; taskStatus: string | null },
  task: { id: number; state: string },
) {
  if (!qualityTaskActive(task.state)) return false;
  const recorded = ticket.taskNumber === task.id ? taskStateLabel(ticket.taskStatus) : "";
  return !cancelled.test(recorded) && !closed.test(recorded) && !isTerminalWorkItemState(recorded);
}

export function hasQualityDeliveryVersion(version: string | null | undefined) {
  return /\b\d+(?:\.\d+){1,3}\b/.test(version ?? "");
}

function waitingStatus(ticket: TicketState) {
  const status = norm(ticket.status).replace(/\s*[»›>]\s*/g, " ");
  return status === "aguardando" && ticket.justification?.trim()
    ? status + " " + norm(ticket.justification)
    : status;
}

export function qualityTicketIsWaiting(ticket: TicketState) {
  const status = waitingStatus(ticket);
  return waitingForCustomer.test(status) || waitingForVersion.test(status)
    || /^aguardando (?:resposta|retorno)(?: d[oa] (?:cliente|analista|suporte|fabrica|desenvolvimento|terceiro))?\b/.test(status)
    || /^(?:pausad[oa]|parad[oa])\b/.test(status) || norm(ticket.baseStatus) === "stopped";
}

export function qualityLastMovement(ticket: { lastActionDate?: Date | null; lastUpdate?: Date | null }, now: Date) {
  const dates = [ticket.lastActionDate, ticket.lastUpdate].filter((date): date is Date =>
    date instanceof Date && Number.isFinite(date.getTime()) && date <= now,
  );
  return dates.reduce<Date | null>((latest, date) => !latest || date > latest ? date : latest, null);
}

export function hasOverdueCustomerReturn(ticket: TicketState & { lastActionDate?: Date | null; lastUpdate?: Date | null }, now: Date) {
  if (!qualityTicketOpen(ticket) || !waitingForCustomer.test(waitingStatus(ticket))) return false;
  const movement = qualityLastMovement(ticket, now);
  return Boolean(movement && now.getTime() - movement.getTime() >= 72 * 60 * 60 * 1000);
}

export function overdueQualityFirstResponse(ticket: TicketState & {
  ticketType?: number | null;
  createdDate?: Date | null;
  responseSlaIndicator?: string | null;
  firstResponseDueDate?: Date | null;
  slaResponseDueDate?: Date | null;
  firstResponseDate?: Date | null;
  slaRealResponseDate?: Date | null;
  slaPaused?: boolean | null;
}, now: Date) {
  const dueAt = ticket.slaResponseDueDate ?? ticket.firstResponseDueDate;
  if (!dueAt || !Number.isFinite(dueAt.getTime()) || dueAt >= now || (ticket.createdDate && dueAt < ticket.createdDate)) return null;
  if (ticket.ticketType !== 2 || !qualityTicketOpen(ticket) || qualityTicketIsWaiting(ticket) || ticket.slaPaused
      || ticket.firstResponseDate || ticket.slaRealResponseDate
      || /^(?:cumprido|atingido|dentro do prazo|on time|met)$/.test(norm(ticket.responseSlaIndicator))) return null;
  return dueAt;
}

export function qualityClientKey(value: string | null | undefined) {
  return norm(resolveSimerClient(value) ?? value).replace(/[^a-z0-9]+/g, " ").trim();
}

export function qualityOwnerKey(value: string | null | undefined) {
  return norm(resolveSupportCreator(value) ?? value).replace(/\s+/g, " ");
}

function reads(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> =>
    item !== null && typeof item === "object" && !Array.isArray(item),
  ) : [];
}

function rawDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function sortedHistory<T extends { changedDate: Date | null }>(rows: readonly T[], now: Date) {
  return rows.filter(row => row.changedDate instanceof Date && row.changedDate <= now)
    .sort((left, right) => left.changedDate!.getTime() - right.changedDate!.getTime());
}

export function qualityRecordedHistory(ticket: {
  ownerHistories?: readonly OwnerChange[];
  statusHistories?: readonly StatusChange[];
  reopenedDate?: Date | null;
  rawData?: unknown;
}, now: Date) {
  const raw = (ticket.rawData ?? {}) as { ownerHistories?: unknown; statusHistories?: unknown; reopenedIn?: unknown };
  const owners = ticket.ownerHistories?.length ? ticket.ownerHistories : reads(raw.ownerHistories).map(row => {
    const person = row.owner as { businessName?: string; name?: string } | null;
    return { ownerName: person?.businessName ?? person?.name ?? null, changedDate: rawDate(row.changedDate) };
  });
  const statuses = ticket.statusHistories?.length ? ticket.statusHistories : reads(raw.statusHistories).flatMap(row =>
    typeof row.status === "string" ? [{ status: row.status, changedDate: rawDate(row.changedDate) }] : [],
  );
  let ownerHandoffs = 0;
  let previousOwner = "";
  for (const change of sortedHistory(owners, now)) {
    const next = qualityOwnerKey(change.ownerName);
    if (!next || next === previousOwner) continue;
    if (previousOwner) ownerHandoffs++;
    previousOwner = next;
  }

  let reopenCount = 0;
  let previousStatus = "";
  for (const change of sortedHistory(statuses, now)) {
    const next = norm(change.status);
    if (!next || next === previousStatus) continue;
    if (/^reabert[oa]\b/.test(next) || (closed.test(previousStatus) && qualityTicketOpen({ status: next, baseStatus: null }))) reopenCount++;
    previousStatus = next;
  }
  const reopenedAt = ticket.reopenedDate ?? rawDate(raw.reopenedIn);
  return { ownerHandoffs, reopenCount: Math.max(reopenCount, reopenedAt && reopenedAt <= now ? 1 : 0) };
}

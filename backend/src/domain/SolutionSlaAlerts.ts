import { isAliarePause, isSlaEligibleCategory, normalizeSlaLabel } from "./AliareSlaRules";
import { qualityTicketOpen } from "./OperationalQualityEvidence";

const hour = 3_600_000;
export const slaAlertLabels = {
  critical: "Vence em até 2 horas",
  overdue: "SLA de solução vencido",
  warning: "Vence entre 2 e 8 horas",
  handoff: "Revisar encaminhamento ao N2",
} as const;
export type SlaBand = keyof typeof slaAlertLabels;
export type SlaSignal = { band: SlaBand; since: Date };
type Assignment = { ownerTeam: string | null; changedDate: Date | null };
type Candidate = {
  baseStatus: string | null; status: string; justification: string | null; category: string | null;
  ownerTeam: string | null; ownerHistories: Assignment[]; reopenedDate: Date | null;
  createdDate: Date; slaPaused: boolean | null; dueDate: Date | null; slaSolutionDueDate: Date | null;
};
function isLevelOne(team: string | null) {
  const label = normalizeSlaLabel(team);
  return /\bsimer\b/.test(label) && /\bn1\b/.test(label);
}

// A troca de analista na mesma equipe mantém a permanência. Uma reabertura inicia nova contagem.
function levelOneSince(ticket: Candidate, now: Date) {
  if (!isLevelOne(ticket.ownerTeam) || !ticket.ownerHistories.length) return null;
  let since: Date | null = null;
  let last: Date | null = null;
  let previousN1 = false;
  for (const entry of ticket.ownerHistories) { // ordenadas por changedDate crescente
    if (!entry.changedDate || entry.changedDate > now) return null;
    const n1 = isLevelOne(entry.ownerTeam);
    if (last && +last === +entry.changedDate && n1 !== previousN1) return null;
    since = n1 ? since ?? entry.changedDate : null;
    previousN1 = n1;
    last = entry.changedDate;
  }
  return since && new Date(Math.max(+since, +ticket.createdDate, +(ticket.reopenedDate ?? 0)));
}

export function solutionSlaSignals(ticket: Candidate, now: Date) {
  const signals: SlaSignal[] = [];
  const status = normalizeSlaLabel(ticket.status);
  if (!qualityTicketOpen(ticket) || ticket.createdDate > now || ticket.baseStatus === "Stopped" || ticket.slaPaused ||
      /^pausad/.test(status) || isAliarePause(status) || isAliarePause(status + " " + (ticket.justification ?? ""))) {
    return signals;
  }
  const deadline = ticket.slaSolutionDueDate ?? ticket.dueDate;
  if (deadline && deadline >= ticket.createdDate && ticket.category?.trim() && isSlaEligibleCategory(ticket.category) &&
      normalizeSlaLabel(ticket.category) !== "solicitacao") {
    const remaining = +deadline - +now;
    if (remaining <= 8 * hour) {
      const band = remaining <= 0 ? "overdue" : remaining <= 2 * hour ? "critical" : "warning";
      const offset = band === "overdue" ? 0 : band === "critical" ? 2 : 8;
      signals.push({ band, since: new Date(Math.max(+ticket.createdDate, +deadline - offset * hour)) });
    }
  }
  const entered = levelOneSince(ticket, now);
  if (entered && +now - +entered > 24 * hour) signals.push({ band: "handoff", since: new Date(+entered + 24 * hour) });
  return signals;
}

export const slaTargets = { response: 75, solution: 97 } as const;
export type CalculatedSlaKind = "response" | "solution";

export type CalculatedSlaTicket = {
  supportMetrics?: { resolved: boolean } & Partial<Record<CalculatedSlaKind, "within" | "outside" | "unmeasured" | "excluded">>;
  baseStatus?: string | null;
  status?: string | null;
  canceledDate?: string | null;
  category?: string | null;
  firstResponseDueDate?: string | null;
  firstResponseDate?: string | null;
  dueDate?: string | null;
  resolvedDate?: string | null;
  closedDate?: string | null;
};

export type CalculatedSlaSummary<T extends CalculatedSlaTicket> = {
  within: number;
  outside: number;
  unmeasured: number;
  measured: number;
  percentage: number | null;
  withinTickets: T[];
  outsideTickets: T[];
  unmeasuredTickets: T[];
  measuredTickets: T[];
};

/**
 * SLA calculado pelo Hub a partir dos marcos temporais disponíveis no Ticket.
 * Não representa os indicadores responseSlaIndicator/solutionSlaIndicator:
 * esses campos não são expostos pelo TicketApiDto utilizado na integração.
 */
export function calculateTimestampSla<T extends CalculatedSlaTicket>(
  tickets: T[],
  kind: CalculatedSlaKind,
): CalculatedSlaSummary<T> {
  const withinTickets: T[] = [];
  const outsideTickets: T[] = [];
  const unmeasuredTickets: T[] = [];

  tickets.forEach((ticket) => {
    const official = ticket.supportMetrics?.[kind];
    if (official) {
      if (official === "within") withinTickets.push(ticket);
      if (official === "outside") outsideTickets.push(ticket);
      if (official === "unmeasured") unmeasuredTickets.push(ticket);
      return;
    }
    // Contrato original da Implantação e de snapshots anteriores.
    const category = (ticket.category ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    if (kind === "solution" && ["adequacao", "solicitacao", "solicitacao de servico", "evolucao"].includes(category)) return;
    if (kind === "response" && (ticket.canceledDate || /cancel/i.test(ticket.baseStatus ?? "") || /cancel/i.test(ticket.status ?? ""))) return;
    const due = parseDate(kind === "response" ? ticket.firstResponseDueDate : ticket.dueDate);
    const completed = parseDate(
      kind === "response"
        ? ticket.firstResponseDate
        : ticket.resolvedDate,
    );

    if (!due || !completed) {
      unmeasuredTickets.push(ticket);
      return;
    }

    if (completed.getTime() <= due.getTime()) withinTickets.push(ticket);
    else outsideTickets.push(ticket);
  });

  const measuredTickets = [...withinTickets, ...outsideTickets];
  const measured = measuredTickets.length;
  return {
    within: withinTickets.length,
    outside: outsideTickets.length,
    unmeasured: unmeasuredTickets.length,
    measured,
    percentage: measured ? Math.round(withinTickets.length / measured * 1000) / 10 : null,
    withinTickets,
    outsideTickets,
    unmeasuredTickets,
    measuredTickets,
  };
}

function parseDate(value: string | null | undefined) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

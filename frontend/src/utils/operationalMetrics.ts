export type OperationalMetricTicket = {
  supportMetrics?: { resolved: boolean };
  createdDate: string;
  resolvedDate?: string | null;
  closedDate?: string | null;
  baseStatus?: string | null;
  ticketType?: number | null;
  status?: string | null;
  canceledDate?: string | null;
  isWithSimer?: boolean;
};

export type OperationalPeriod = { start: Date; end: Date };

const inPeriod = (value: string | null | undefined, period: OperationalPeriod) => {
  if (!value) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date >= period.start && date <= period.end;
};

const OPEN_BASE_STATUSES = new Set(["new", "inattendance", "stopped"]);

/**
 * Backlog atual segue os estados canônicos aceitos pelo backend.
 * Status ausente/desconhecido não deve ser presumido como pendente.
 */
export const isOperationallyOpen = (ticket: Pick<OperationalMetricTicket, "baseStatus">) => {
  const baseStatus = (ticket.baseStatus ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return OPEN_BASE_STATUSES.has(baseStatus);
};

export const isTicketCancelled = (ticket: OperationalMetricTicket) => {
  const baseStatus = (ticket.baseStatus ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const status = (ticket.status ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return Boolean(ticket.canceledDate) || baseStatus === "canceled" || status.includes("cancel");
};

// O servidor classifica apenas os tickets do Suporte. A Implantação conserva
// seu contrato de eventos, inclusive em uma consulta das duas carteiras.
export function resolvedInPeriod(ticket: OperationalMetricTicket, period: OperationalPeriod) {
  return ticket.supportMetrics?.resolved !== false && inPeriod(ticket.resolvedDate, period);
}

export function isReportClosed(ticket: OperationalMetricTicket) {
  return (ticket.baseStatus?.toLowerCase() === "closed" || (!ticket.baseStatus && ticket.status?.toLowerCase() === "fechado")) && !isTicketCancelled(ticket);
}

export function buildOperationalCohorts<T extends OperationalMetricTicket>(
  tickets: T[],
  period: OperationalPeriod,
  scope: "currentSimer" | "allImported" = "currentSimer",
) {
  const simer = scope === "allImported" ? tickets : tickets.filter((ticket) => ticket.isWithSimer === true);
  return {
    entries: simer.filter((ticket) => inPeriod(ticket.createdDate, period)),
    resolved: simer.filter((ticket) => resolvedInPeriod(ticket, period)),
    closed: simer.filter((ticket) => inPeriod(ticket.resolvedDate, period) && isReportClosed(ticket)),
    backlog: simer.filter((ticket) => ticket.ticketType === 2 && isOperationallyOpen(ticket)),
    pendingInPeriod: simer.filter((ticket) => ticket.ticketType === 2 && isOperationallyOpen(ticket) && inPeriod(ticket.createdDate, period)),
  };
}

export type MetricAuditInput = {
  entries: number;
  resolved: number;
  closed: number;
  backlog: number;
  responseMeasured?: number;
  responseWithin?: number;
  solutionMeasured?: number;
  solutionWithin?: number;
  responseDrilldown?: number;
  solutionDrilldown?: number;
};

export type MetricAuditIssue = {
  severity: "error" | "warning";
  code: string;
  message: string;
};

export function auditOperationalMetrics(input: MetricAuditInput): MetricAuditIssue[] {
  const issues: MetricAuditIssue[] = [];
  const pairs: Array<[string, number | undefined, number | undefined]> = [
    ["SLA_RESPONSE", input.responseWithin, input.responseMeasured],
    ["SLA_SOLUTION", input.solutionWithin, input.solutionMeasured],
  ];
  for (const [code, within, measured] of pairs) {
    if (within != null && measured != null && (within < 0 || measured < 0 || within > measured)) {
      issues.push({ severity: "error", code, message: `${code}: quantidade no prazo incompatível com o denominador.` });
    }
  }
  if (input.responseDrilldown != null && input.responseMeasured != null && input.responseDrilldown !== input.responseMeasured) {
    issues.push({ severity: "error", code: "RESPONSE_DRILLDOWN", message: "SLA 1ª resposta: card e drill-down usam universos diferentes." });
  }
  if (input.solutionDrilldown != null && input.solutionMeasured != null && input.solutionDrilldown !== input.solutionMeasured) {
    issues.push({ severity: "error", code: "SOLUTION_DRILLDOWN", message: "SLA solução: card e drill-down usam universos diferentes." });
  }
  return issues;
}


export type DataCoverage = {
  total: number;
  populated: number;
  missing: number;
  rate: number;
};

export function dataCoverage<T>(rows: T[], predicate: (row: T) => boolean): DataCoverage {
  const populated = rows.filter(predicate).length;
  const total = rows.length;
  return {
    total,
    populated,
    missing: Math.max(0, total - populated),
    rate: total ? Math.round((populated / total) * 1000) / 10 : 0,
  };
}

export function classifyCoverage(coverage: DataCoverage): "complete" | "partial" | "unavailable" | "empty" {
  if (coverage.total === 0) return "empty";
  if (coverage.populated === 0) return "unavailable";
  if (coverage.populated === coverage.total) return "complete";
  return "partial";
}

export type SatisfactionFields = {
  surveyResponses?: { value: number; responseDate: string }[];
  satisfactionScore?: number | null;
  satisfactionDate?: string | null;
};

/** Cada resposta tem seu próprio mês, inclusive quando o mesmo ticket recebe mais de uma avaliação. */
export function summarizeSurveys<T extends SatisfactionFields>(rows: T[], period: OperationalPeriod) {
  let measured = 0;
  let positive = 0;
  let sum = 0;
  const tickets: T[] = [];
  const positiveTickets: T[] = [];
  const otherTickets: T[] = [];
  for (const ticket of rows) {
    const responses = ticket.surveyResponses ?? [{ value: ticket.satisfactionScore, responseDate: ticket.satisfactionDate }];
    const valid = responses.filter(({ value, responseDate }) =>
      typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5 && inPeriod(responseDate, period));
    if (!valid.length) continue;
    tickets.push(ticket);
    measured += valid.length;
    for (const response of valid) sum += response.value ?? 0;
    const count = valid.filter(({ value }) => (value ?? 0) >= 4).length;
    positive += count;
    if (count) positiveTickets.push(ticket);
    if (count < valid.length) otherTickets.push(ticket);
  }
  return { measured, average: measured ? Math.round(sum / measured * 100) / 100 : null, positive, tickets, positiveTickets, otherTickets, percentage: measured ? Math.round(positive / measured * 1000) / 10 : null };
}

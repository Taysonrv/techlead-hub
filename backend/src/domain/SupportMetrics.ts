import type { Prisma, Ticket } from "@prisma/client";

export const norm = (v: string | null | undefined) =>
  (v ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").toUpperCase();
export const localTime = (d: Date) => new Date(+d - 10800000).toISOString().slice(0, 16);
export const day = (d: Date) => localTime(d).slice(0, 10);
const completed = ["RESOLVIDO", "RESOLVED", "CLOSED", "FECHADO"];
export const terminal = (s: string) => completed.includes(s);
export const canceled = (s: string) => ["CANCELADO", "CANCELED", "CANCELLED"].includes(s);
export const waiting = ["RETORNO DO CLIENTE", "VALIDAR VERSAO"];
export const excludedSolution = ["ADEQUACAO", "SOLICITACAO DE SERVICO", "PESQUISA DE SATISFACAO"];

type State = Pick<Ticket, "baseStatus" | "status" | "resolvedDate">;
export function resolutionDate(t: State) {
  return terminal(norm(t.baseStatus || t.status)) ? t.resolvedDate : null;
}
export function resolvedWhere(date: Prisma.DateTimeNullableFilter<"Ticket">): Prisma.TicketWhereInput {
  const status = { in: completed, mode: "insensitive" as const };
  return { resolvedDate: date, OR: [{ baseStatus: status },
    { AND: [{ OR: [{ baseStatus: null }, { baseStatus: "" }] }, { status }] }] };
}

type Measurement = State & Pick<Ticket, "category" | "slaSolutionDueDate" | "slaRealResponseDate" | "slaResponseDueDate">;
const result = (actual: Date | null, due: Date | null): "unmeasured" | "within" | "outside" =>
  !actual || !due ? "unmeasured" : actual <= due ? "within" : "outside";

// Um prazo operacional estimado não substitui os marcos oficiais do Movidesk.
export function supportMetrics(t: Measurement) {
  const done = resolutionDate(t);
  return {
    resolved: !!done,
    response: canceled(norm(t.baseStatus || t.status)) ? "excluded" as const
      : result(t.slaRealResponseDate, t.slaResponseDueDate),
    solution: !done || excludedSolution.includes(norm(t.category)) ? "excluded" as const
      : result(done, t.slaSolutionDueDate),
  };
}

type Event = { changedDate: Date | null; status: string | null; justification: string | null };
export const isReopening = (previous: string, current: string) =>
  terminal(previous) && !terminal(current) && !canceled(current);

// Histórico em ordem de data e ID. O fim do intervalo é exclusivo.
export function backlogSpans(events: readonly Event[], final: boolean, position: Date) {
  const timeline = events.filter((e): e is Event & {changedDate: Date} => !!e.changedDate && e.changedDate <= position);
  return timeline.flatMap((event, i) => {
    const status = norm(event.status);
    if (terminal(status) || canceled(status)) return [];
    const de = day(event.changedDate);
    const next = timeline[i + 1];
    const ate = next ? day(next.changedDate) : final ? day(position) : "";
    if (ate && ate <= de) return [];
    const controle = status === "AGUARDANDO" && waiting.includes(norm(event.justification)) ? "Cliente" : "Suporte";
    return [{ de, ate, controle }];
  });
}

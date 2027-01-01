import { movideskDashboardScope } from "../domain/OperationalScope";
import { prisma } from "../database/prisma";
import { day, holidays, localTime, norm, parameters, prepare, scope } from "../domain/SupportIndicators";

const fields = {
  id: true,
  movideskId: true,
  subject: true,
  ticketType: true,
  owner: true,
  ownerTeam: true,
  client: true,
  category: true,
  urgency: true,
  status: true,
  baseStatus: true,
  justification: true,
  isDeleted: true,
  serviceFirstLevel: true,
  serviceSecondLevel: true,
  serviceThirdLevel: true,
  createdDate: true,
  resolvedDate: true,
  closedDate: true,
  slaSolutionDueDate: true,
  slaResponseDueDate: true,
  slaRealResponseDate: true,
  slaSolutionTimeMinutes: true,
  slaResponseTimeMinutes: true,
} as const;

export async function movideskPosition() {
  const sync = await prisma.importRun.findFirst({
    where: { source: "MOVIDESK_API", status: "SUCCESS", finishedAt: { not: null } },
    orderBy: { finishedAt: "desc" },
    select: { finishedAt: true },
  });
  const position =
    sync?.finishedAt ?? (await prisma.ticket.aggregate({ _max: { importedAt: true } }))._max.importedAt;
  return { position, sync };
}

async function appointmentsFor(position: Date, excluded: Set<string>, config: ReturnType<typeof parameters>) {
  const appointments = await prisma.movideskTimeAppointment.findMany({
    where: {
      date: { gte: new Date("2026-06-01T00:00:00Z"), lte: position },
      action: { isDeleted: false, ticket: { isDeleted: false } },
    },
    select: {
      createdByName: true,
      accountedTime: true,
      workTime: true,
      date: true,
      action: { select: { ticketId: true } },
    },
  });
  return appointments.flatMap((a) => {
    const pessoa = config.agents.get(norm(a.createdByName));
    if (!pessoa || !a.date) return [];
    // Date-only entries in the import have midnight UTC and represent a civil day.
    const data = a.date.toISOString().endsWith("T00:00:00.000Z")
      ? a.date.toISOString().slice(0, 10)
      : day(a.date);
    const [h = 0, m = 0, s = 0] = (a.workTime || "").split(":").map(Number);
    const minutos = a.accountedTime == null ? h * 60 + m + s / 60 : Number(a.accountedTime) * 60;
    return minutos > 0
      ? [
          {
            data,
            pessoa,
            minutos,
            id: a.action.ticketId,
            util: ![0, 6].includes(new Date(data).getUTCDay()) && !excluded.has(data),
          },
        ]
      : [];
  });
}

// Somente totais da equipe. Tickets e autores de apontamentos internos não
// fazem parte do contrato da tela Desempenho.
export async function supportHours() {
  const { position } = await movideskPosition();
  if (!position) return null;
  const today = day(position);
  const entries = await appointmentsFor(position, holidays(+today.slice(0, 4)), parameters());
  const days = new Map<string, { minutes: number; authors: Set<string> }>();
  for (const entry of entries) {
    if (entry.data >= today) continue;
    const bucket = days.get(entry.data) ?? { minutes: 0, authors: new Set<string>() };
    bucket.minutes += entry.minutos;
    if (entry.util) bucket.authors.add(entry.pessoa);
    days.set(entry.data, bucket);
  }
  return { today, days: [...days].map(([date, row]) => ({ date, minutes: row.minutes, people: row.authors.size })) };
}

export async function supportIndicators() {
  const config = parameters();
  const { position, sync } = await movideskPosition();
  if (!position) return null;
  const excluded = holidays(+day(position).slice(0, 4));
  const [candidates, surveys, peopleHours] = await Promise.all([
    prisma.ticket.findMany({
      where: {
        ...movideskDashboardScope(),
        createdDate: { lte: position },
      },
      select: fields,
    }),
    prisma.movideskSurveyResponse.findMany({
      where: {
        type: 2,
        responseDate: { gte: new Date("2025-01-01T03:00:00Z"), lte: position },
        value: { gte: 1, lte: 5 },
      },
      select: { ticketId: true, value: true, responseDate: true },
    }),
    appointmentsFor(position, excluded, config),
  ]);
  const eligible = candidates.filter((t) => scope(t, config));
  const ids = new Set(eligible.map((t) => t.id));
  const extra = [...new Set(peopleHours.map((a) => a.id).filter((id) => !ids.has(id)))];
  const tickets = [],
    permanencia = [],
    warnings: string[] = [];
  const publicIds = new Set(eligible.map((t) => t.movideskId));
  const numbers = new Map(eligible.map((t) => [t.id, String(t.movideskId)]));
  let missing = 0,
    unknown = 0;
  for (let start = 0; start < eligible.length; start += 500) {
    const batch = eligible.slice(start, start + 500);
    const events = await prisma.movideskStatusHistory.findMany({
      where: { ticketId: { in: batch.map((t) => t.id) }, changedDate: { lte: position } },
      select: {
        ticketId: true,
        changedDate: true,
        status: true,
        justification: true,
        changedByName: true,
        changedById: true,
        rawData: true,
      },
      orderBy: [{ changedDate: "asc" }, { id: "asc" }],
    });
    const grouped = new Map<number, typeof events>();
    for (const e of events) {
      if (!grouped.has(e.ticketId)) grouped.set(e.ticketId, []);
      grouped.get(e.ticketId)!.push(e);
    }
    for (const t of batch) {
      const { row, spans, incomplete } = prepare(
        t,
        grouped.get(t.id) ?? [],
        position,
        excluded,
        scope(t, config),
      );
      row.responsavel = config.agents.get(norm(row.responsavel)) ?? row.responsavel;
      tickets.push(row);
      permanencia.push(...spans);
      if (incomplete) missing++;
      if (row.fechado_por === "desconhecido") unknown++;
    }
  }
  for (let start = 0; start < extra.length; start += 500) {
    const others = await prisma.ticket.findMany({
      where: { id: { in: extra.slice(start, start + 500) }, isDeleted: false },
      select: fields,
    });
    for (const t of others) {
      numbers.set(t.id, String(t.movideskId));
      tickets.push(prepare(t, [], position, excluded, null).row);
    }
  }
  const apont_ticket = peopleHours.flatMap(({ id, ...a }) =>
    numbers.has(id) ? [{ ...a, ticket: numbers.get(id)! }] : [],
  );
  const csat = surveys.flatMap((r) =>
    r.ticketId && publicIds.has(r.ticketId) && r.responseDate
      ? [{ ticket: String(r.ticketId), nota: r.value, avaliado_em: day(r.responseDate) }]
      : [],
  );
  if (!sync) warnings.push("Posição baseada na última importação local.");
  if (!eligible.some((t) => day(t.createdDate) < "2026-01-01"))
    warnings.push("Cobertura de 2025 não confirmada.");
  if (missing)
    warnings.push(
      missing +
        " tickets com histórico ausente ou divergente. Backlog, reaberturas e tempos podem estar incompletos.",
    );
  if (unknown) warnings.push(unknown + " fechamentos sem identificação suficiente.");
  if (tickets.some((t) => /:(desconhecido|sistema)/.test(t.reaberturas)))
    warnings.push("Há reaberturas sem perfil de cliente ou agente no evento.");
  if (!apont_ticket.length) warnings.push("Sem apontamentos sincronizados para a equipe.");
  if (!csat.length) warnings.push("Sem avaliações sincronizadas no escopo.");
  return {
    position: localTime(position),
    tickets,
    csat,
    apont_ticket,
    permanencia,
    holidays: [...excluded],
    warnings,
  };
}

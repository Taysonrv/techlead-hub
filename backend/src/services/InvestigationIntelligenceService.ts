import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { deliveryVersions } from "../domain/AzureDeliveryVersion";
import { coordinationDateBoundary, coordinationMonthKey } from "../domain/CoordinationPeriod";
import {
  investigationLabel, investigationSearchTerms, investigationService, rankInvestigationCases,
} from "../domain/TicketInvestigation";
import { OPERATIONAL_SCOPE_START, resolveSimerClient, scopedAzureWhere, scopedTicketWhere } from "../domain/OperationalScope";
import { filterKnownProblemsToScope } from "./KnownProblemScopeService";

const caseFields = {
  movideskId: true, subject: true, client: true, category: true, cause: true, status: true,
  service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true,
  taskNumber: true, registeredVersion: true, deliveredVersion: true, createdDate: true,
} satisfies Prisma.TicketSelect;

const workItemFields = {
  id: true, title: true, workItemType: true, state: true, client: true, module: true, process: true,
  movideskTicket: true, participantMovideskTickets: true,
  registeredVersion: true, deliveredVersion: true, azureCreatedAt: true, activatedAt: true,
  stateChangedAt: true, azureChangedAt: true, azureClosedAt: true,
} satisfies Prisma.AzureWorkItemSelect;

type Case = Prisma.TicketGetPayload<{ select: typeof caseFields }>;
type SimilarCase = ReturnType<typeof rankInvestigationCases<Case>>[number];
type WorkItem = Prisma.AzureWorkItemGetPayload<{ select: typeof workItemFields }>;
type TicketLink = Pick<Case, "movideskId" | "taskNumber">;
type KnownProblem = {
  id: number; title: string; status: string; symptom: string; workaround: string | null; version: string | null;
  client: string | null; movideskTicket: string | null; azureWorkItem: string | null;
};

function totals(values: Array<string | null>) {
  const counts = new Map<string, { name: string; total: number }>();
  for (const value of values) {
    if (!value?.trim()) continue;
    const key = investigationLabel(value);
    const current = counts.get(key);
    if (current) current.total++;
    else counts.set(key, { name: value, total: 1 });
  }
  return [...counts.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
}

function shiftMonth(key: string, offset: number) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1 + offset, 1)).toISOString().slice(0, 7);
}

function linkedIds(item: WorkItem, tickets: TicketLink[]) {
  const participants = new Set((item.participantMovideskTickets ?? "").split(",").map(Number));
  return tickets.filter(ticket => item.id === ticket.taskNumber
    || item.movideskTicket === ticket.movideskId || participants.has(ticket.movideskId))
    .map(ticket => ticket.movideskId);
}

function workItemLinks(tickets: TicketLink[]): Prisma.AzureWorkItemWhereInput {
  return {
    OR: [
      { id: { in: [...new Set(tickets.flatMap(ticket => ticket.taskNumber ? [ticket.taskNumber] : []))] } },
      { movideskTicket: { in: tickets.map(ticket => ticket.movideskId) } },
      ...tickets.map(ticket => ({ participantMovideskTickets: { contains: `,${ticket.movideskId},` } })),
    ],
  };
}

export class InvestigationIntelligenceService {
  async findSimilar(ticket: Case) {
    const terms = investigationSearchTerms(ticket.subject);
    const service = investigationService(ticket);
    const client = resolveSimerClient(ticket.client);
    const searches: Prisma.TicketWhereInput[] = [];
    if (ticket.taskNumber) searches.push({ taskNumber: ticket.taskNumber });
    if (terms.length) {
      searches.push({ OR: terms.map(term => ({ subject: { contains: term, mode: "insensitive" } })) });
      if (client) searches.push({ client: { equals: client, mode: "insensitive" } });
      if (service) searches.push({ OR: [
        { serviceThirdLevel: { equals: service, mode: "insensitive" } },
        { serviceSecondLevel: { equals: service, mode: "insensitive" } },
        { serviceFirstLevel: { equals: service, mode: "insensitive" } },
        { service: { contains: service, mode: "insensitive" } },
      ] });
    }

    const samples = await Promise.all(searches.map(match => prisma.ticket.findMany({
      where: scopedTicketWhere({ AND: [{ movideskId: { not: ticket.movideskId } }, match] }),
      select: caseFields,
      orderBy: [{ createdDate: "desc" }, { movideskId: "desc" }],
      take: 60,
    })));
    const unique = [...new Map(samples.flat().map(item => [item.movideskId, item])).values()];
    return rankInvestigationCases(ticket, unique).slice(0, 12);
  }

  async findWorkItems(ticket: TicketLink, similar: TicketLink[]) {
    const find = (related: TicketLink[], take: number) => prisma.azureWorkItem.findMany({
      where: scopedAzureWhere(workItemLinks(related)),
      select: workItemFields,
      orderBy: [{ azureChangedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      take,
    });
    const [direct, comparison] = await Promise.all([
      find([ticket], 40),
      similar.length ? find(similar, 30) : [],
    ]);
    const unique = [...new Map([...direct, ...comparison].map(item => [item.id, item])).values()];
    return unique.flatMap(item => {
      const linkedTicketIds = linkedIds(item, [ticket, ...similar]);
      if (!linkedTicketIds.length) return [];
      return [{ ...item, linkedTicketIds, direct: linkedTicketIds.includes(ticket.movideskId) }];
    });
  }

  async findKnownProblems(ticketId: number, directTaskIds: number[]) {
    const linkedTask = directTaskIds.length
      ? Prisma.sql`OR BTRIM("azureWorkItem") IN (${Prisma.join(directTaskIds.map(String))})`
      : Prisma.empty;
    const rows = await prisma.$queryRaw<KnownProblem[]>`
      SELECT "id", "title", "status", "symptom", "workaround", "version", "client", "movideskTicket", "azureWorkItem"
      FROM "KnownProblem"
      WHERE "archived" = FALSE AND (BTRIM("movideskTicket") = ${String(ticketId)} ${linkedTask})
      ORDER BY "updatedAt" DESC, "id" DESC
      LIMIT 10
    `;
    return filterKnownProblemsToScope(rows);
  }

  async analyze(ticket: Case, similar: SimilarCase[], now = new Date()) {
    const client = resolveSimerClient(ticket.client);
    const service = investigationService(ticket);
    const currentMonth = coordinationMonthKey(ticket.createdDate);
    const firstScopeMonth = coordinationMonthKey(OPERATIONAL_SCOPE_START);
    const firstMonth = [firstScopeMonth, shiftMonth(currentMonth, -11)].sort().at(-1)!;
    const firstMonthStart = coordinationDateBoundary(`${firstMonth}-01`)!;
    const since = new Date(Math.max(firstMonthStart.getTime(), OPERATIONAL_SCOPE_START.getTime()));
    const nextMonthStart = coordinationDateBoundary(`${shiftMonth(currentMonth, 1)}-01`)!;
    const until = new Date(Math.min(nextMonthStart.getTime(), now.getTime()));
    const validHistory = Boolean(client && since < until && ticket.createdDate <= now);
    const clientTickets = validHistory ? await prisma.ticket.findMany({
      where: scopedTicketWhere({ client: { equals: client, mode: "insensitive" }, createdDate: { gte: since, lt: until } }),
      select: {
        service: true, serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true, createdDate: true,
      },
    }) : [];

    const monthlyCounts = new Map<string, number>();
    for (const row of clientTickets) {
      const month = coordinationMonthKey(row.createdDate);
      monthlyCounts.set(month, (monthlyCounts.get(month) ?? 0) + 1);
    }
    const monthly = validHistory
      ? Array.from({ length: 12 }, (_, index) => shiftMonth(firstMonth, index))
        .filter(month => month <= currentMonth)
        .map(month => ({ month, total: monthlyCounts.get(month) ?? 0,
          partial: (month === firstMonth && firstMonthStart < since) || (month === currentMonth && until < nextMonthStart),
        }))
      : [];
    const serviceCases = service ? clientTickets.filter(row => investigationLabel(investigationService(row)) === investigationLabel(service)).length : 0;
    const strong = similar.filter(item => item.strong);
    const clients = new Set([client, ...strong.map(item => resolveSimerClient(item.client))].filter(Boolean));
    const version = totals(strong.flatMap(item => deliveryVersions(item.deliveredVersion)))[0];

    const signals: Array<{ severity: "info" | "warning"; title: string; detail: string }> = [];
    if (clients.size >= 2) signals.push({
      severity: "warning", title: "Casos em mais de um cliente",
      detail: `Este atendimento e os casos próximos envolvem ${clients.size} clientes. Compare a reprodução e o ambiente de cada um.`,
    });
    if (version && version.total >= 3) signals.push({
      severity: "info", title: "Versão de entrega em comum",
      detail: `${version.total} casos próximos têm a versão de entrega ${version.name} registrada. Confira a versão em uso no cliente.`,
    });

    const baseline = monthly.slice(0, -1).filter(month => !month.partial);
    const average = baseline.length ? baseline.reduce((sum, row) => sum + row.total, 0) / baseline.length : 0;
    const anchorMonth = monthly.at(-1);
    if (anchorMonth && !anchorMonth.partial && baseline.length >= 3 && average > 0 && anchorMonth.total >= 3 && anchorMonth.total / average >= 1.5) {
      signals.push({ severity: "info", title: "Volume acima da média do cliente",
        detail: `No mês de abertura foram registrados ${anchorMonth.total} chamados, frente à média de ${average.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} nos meses completos anteriores.` });
    }

    return {
      clientHistory: validHistory ? {
        totalTickets: clientTickets.length, serviceCases,
        periodStart: since, periodEnd: new Date(until.getTime() - 1), monthly,
      } : null,
      recurrence: { strongCases: strong.length, clients: clients.size },
      signals,
    };
  }
}

export const investigationIntelligenceService = new InvestigationIntelligenceService();

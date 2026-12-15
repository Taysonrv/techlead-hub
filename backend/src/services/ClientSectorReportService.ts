import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { buildClientSectorReport, reportSectorKey, sectorOptions, type SectorTicketInput } from "../domain/ClientSectorReport";
import { portfolioNames, productionStartForClient, scopedTicketWhere } from "../domain/OperationalScope";

const ticketFields = {
  movideskId: true, subject: true, client: true, createdDate: true, status: true, baseStatus: true, category: true,
  cause: true, causeDetail: true, urgency: true, owner: true, taskNumber: true, businessArea: true, department: true, service: true,
  serviceFirstLevel: true, serviceSecondLevel: true, serviceThirdLevel: true, taskType: true, taskStatus: true, deliveredVersion: true,
} satisfies Prisma.TicketSelect;

const workItemFields = {
  id: true, title: true, workItemType: true, state: true, client: true, participantClients: true, tags: true,
  module: true, process: true, movideskTicket: true, participantMovideskTickets: true,
  azureClosedAt: true, stateChangedAt: true, deliveredVersion: true, criticality: true, blockedProcess: true,
} satisfies Prisma.AzureWorkItemSelect;

export class ClientSectorReportService {
  async options(client: string) {
    const { tickets, tasks } = await this.load(client, false);
    return { sectors: sectorOptions(client, tickets, tasks) };
  }

  async report(params: { client: string; sector: string; from: string; to: string }) {
    const { tickets, tasks } = await this.load(params.client, true);
    const key = reportSectorKey(params.sector);
    const option = sectorOptions(params.client, tickets, tasks).find(sector => sector.key === key);
    if (!option) return null;
    return { ...buildClientSectorReport({ ...params, sector: key }, tickets, tasks), sectorLabel: option.label };
  }

  private async load(client: string, withEvidence: boolean) {
    const ticketWhere = scopedTicketWhere({ client: { in: portfolioNames(client), mode: "insensitive" } });
    const tickets: SectorTicketInput[] = withEvidence
      ? await prisma.ticket.findMany({
          where: ticketWhere, orderBy: { createdDate: "desc" },
          select: {
            ...ticketFields,
            actions: {
              where: { type: 2, isDeleted: false },
              orderBy: [{ createdDate: "desc" }, { id: "desc" }],
              take: 6,
              select: { description: true },
            },
          },
        })
      : (await prisma.ticket.findMany({ where: ticketWhere, select: ticketFields })).map(ticket => ({ ...ticket, actions: [] }));
    const aliases = portfolioNames(client);
    const productionStart = productionStartForClient(client);
    const taskIds = tickets.flatMap(ticket => ticket.taskNumber ? [ticket.taskNumber] : []);
    const ticketIds = tickets.map(ticket => ticket.movideskId);
    // Para entregas, o vínculo com o cliente é a evidência de escopo. O criador da tarefa pode ser da fábrica.
    // Os participantes são gravados pelo sincronizador entre vírgulas. O domínio confere os vínculos antes da exportação.
    const related: Prisma.AzureWorkItemWhereInput[] = [
      { client: { in: aliases, mode: "insensitive" } },
      ...aliases.map(alias => ({ participantClients: { contains: alias, mode: "insensitive" as const } })),
      ...(withEvidence ? [
        { id: { in: taskIds } },
        { movideskTicket: { in: ticketIds } },
        ...ticketIds.map(id => ({ participantMovideskTickets: { contains: `,${id},` } })),
      ] : []),
    ];
    const tasks = await prisma.azureWorkItem.findMany({
      where: { ...(productionStart ? { azureCreatedAt: { gte: productionStart } } : {}), workItemType: { in: ["Correção Clientes", "Evolução", "APOIO"], mode: "insensitive" }, OR: related },
      select: workItemFields,
    });
    return { tickets, tasks };
  }
}

export type SectorReportDocument = NonNullable<Awaited<ReturnType<ClientSectorReportService["report"]>>>;

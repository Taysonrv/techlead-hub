import { movideskPosition } from "./SupportIndicatorsService";
import { resolvedWhere, supportMetrics } from "../domain/SupportMetrics";
import type { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma";
import { deliveryVersions } from "../domain/AzureDeliveryVersion";
import { AZURE_PRODUCTIVITY_TYPES } from "../domain/AzureProductivityRules";
import { buildManagementReport, type ReportSelection } from "../domain/ManagementReport";
import { resolveSimerClient, scopedAzureWhere, scopedTicketWhere, SIMER_CLIENT_SCOPE_NAMES, supportCreatorNames } from "../domain/OperationalScope";
import { REPORT_ADJUSTMENT_LABEL, reportAdjustmentType } from "../domain/ReportAdjustment";

const ticketSelect = {
  movideskId: true, subject: true, client: true, owner: true, category: true, status: true, baseStatus: true, cause: true,
  businessArea: true, department: true, serviceThirdLevel: true, serviceSecondLevel: true, taskNumber: true,
  slaSolutionDueDate: true, slaRealResponseDate: true, slaResponseDueDate: true,
  createdDate: true, resolvedDate: true, closedDate: true, dueDate: true, solutionSlaIndicator: true,
  reopenedDate: true, resolvedInFirstCall: true,
} satisfies Prisma.TicketSelect;

const taskSelect = {
  id: true, title: true, client: true, participantClients: true, participantMovideskTickets: true,
  workItemType: true, state: true, deliveredVersion: true, movideskTicket: true, prioritized: true, blockedProcess: true,
  azureCreatedAt: true, azureClosedAt: true, syncedAt: true,
} satisfies Prisma.AzureWorkItemSelect;

const equals = (value: string) => ({ equals: value, mode: "insensitive" as const });
const isAdjustmentFilter = (value?: string) => value?.toLowerCase() === REPORT_ADJUSTMENT_LABEL.toLowerCase();

async function reportTickets(where: Prisma.TicketWhereInput, category?: string) {
  let categoryFilter: Prisma.TicketWhereInput["category"] = category ? equals(category) : undefined;
  if (isAdjustmentFilter(category)) {
    const categories = await prisma.ticket.findMany({
      where: scopedTicketWhere({ ...where, category: { not: null } }),
      select: { category: true },
      distinct: ["category"],
    });
    categoryFilter = {
      in: categories.flatMap(item => item.category && reportAdjustmentType(item.category) ? [item.category] : []),
      mode: "insensitive",
    };
  }
  return prisma.ticket.findMany({
    where: scopedTicketWhere({ ...where, category: categoryFilter }),
    select: ticketSelect,
    orderBy: [{ createdDate: "desc" }, { movideskId: "desc" }],
  });
}

export async function managementReport(selection: ReportSelection) {
  const { scope, from, to, filters } = selection;
  const date = { gte: from, lte: to };
  const azureOnly = scope === "development" || scope === "versions";
  const position = azureOnly ? null : (await movideskPosition()).position;
  const client = resolveSimerClient(filters.client);
  const clientNames = filters.client
    ? client ? SIMER_CLIENT_SCOPE_NAMES.filter(name => resolveSimerClient(name) === client) : [filters.client]
    : [];
  const creatorNames = filters.analyst ? supportCreatorNames(filters.analyst) : [];
  const workItemType = isAdjustmentFilter(filters.workItemType) ? AZURE_PRODUCTIVITY_TYPES.evolution : filters.workItemType;
  const [rows, azure] = await Promise.all([
    azureOnly ? [] : reportTickets({
      ...(position ? { AND: [{ createdDate: { lte: position } }] } : {}),
      ...(scope.startsWith("operational-") ? { createdDate: date }
        : { OR: [{ createdDate: date }, resolvedWhere(date)] }),
      client: clientNames.length ? { in: clientNames, mode: "insensitive" } : undefined,
      owner: filters.analyst ? equals(filters.analyst) : undefined,
      status: filters.ticketStatus ? equals(filters.ticketStatus) : undefined,
    }, filters.category),
    azureOnly || scope === "executive" ? prisma.azureWorkItem.findMany({
      where: scopedAzureWhere({
        AND: [
          { OR: [{ azureCreatedAt: date }, { azureCreatedAt: null, syncedAt: date }] },
          ...(scope === "versions" ? [{ deliveredVersion: { not: null } }] : [{ workItemType: equals(AZURE_PRODUCTIVITY_TYPES.correction) }]),
          ...(workItemType ? [{ workItemType: equals(workItemType) }] : []),
          ...(filters.azureState ? [{ state: equals(filters.azureState) }] : []),
          ...(clientNames.length ? [{ OR: [
            { client: { in: clientNames, mode: "insensitive" as const } },
            ...clientNames.map(name => ({ participantClients: { contains: name, mode: "insensitive" as const } })),
          ] }] : []),
          ...(filters.analyst ? [{ OR: [
            { assignedToName: equals(filters.analyst) },
            { createdByName: { in: creatorNames.length ? creatorNames : [filters.analyst], mode: "insensitive" as const } },
          ] }] : []),
        ],
      }),
      select: taskSelect,
    }) : [],
  ]);
  const classified = rows.map(row => ({ ...row, supportSla: supportMetrics(row).solution }));
  const tickets = classified.filter(t => t.createdDate >= from && t.createdDate <= to);
  const resolutions = classified.filter(t => supportMetrics(t).resolved && t.resolvedDate && t.resolvedDate >= from && t.resolvedDate <= to);
  const ticketIds = new Set(tickets.map(ticket => ticket.movideskId));
  const declaredTaskIds = new Set(tickets.map(ticket => ticket.taskNumber));
  const filterLinks = scope === "executive" && Boolean(filters.category || filters.ticketStatus);
  const version = filters.version?.toLocaleLowerCase("pt-BR");
  const tasks = azure.flatMap(task => {
    if (client && resolveSimerClient(task.client) !== client &&
      !task.participantClients?.split(/[,;|\n]+/).some(name => resolveSimerClient(name) === client)) return [];
    const versions = deliveryVersions(task.deliveredVersion);
    if ((scope === "versions" && !versions.length) || (version && !versions.includes(version))) return [];
    if (filterLinks && !declaredTaskIds.has(task.id) && !ticketIds.has(task.movideskTicket ?? -1) &&
      !task.participantMovideskTickets?.match(/\d+/g)?.some(id => ticketIds.has(Number(id)))) return [];
    const createdAt = task.azureCreatedAt ?? task.syncedAt;
    return [{ ...task, createdAt, versions: version ? [version] : versions }];
  }).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id);
  return buildManagementReport(selection, tickets, tasks, new Date(), resolutions);
}

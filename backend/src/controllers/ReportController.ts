import type { Response } from "express";
import { prisma } from "../database/prisma";
import { deliveryVersions } from "../domain/AzureDeliveryVersion";
import { coordinationDateBoundary } from "../domain/CoordinationPeriod";
import { managementFilterLabels, managementReportTitles, type ReportFilters, type ReportScope } from "../domain/ManagementReport";
import { OPERATIONAL_SCOPE_START, scopedAzureWhere, scopedTicketWhere, SIMER_CLIENTS, SUPPORT_ANALYSTS } from "../domain/OperationalScope";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { exportManagementWorkbook } from "../services/ExecutiveReportService";
import { exportManagementPdf } from "../services/ManagementPdfService";
import { managementReport } from "../services/ManagementReportService";

const dateLimit = 3660 * 86_400_000;
const filterKeys = Object.keys(managementFilterLabels) as Array<keyof ReportFilters>;

export class ReportController {
  public filters = async (_request: AuthenticatedRequest, response: Response) => {
    try {
      const [categories, statuses, workItems, states, versions] = await Promise.all([
        prisma.ticket.findMany({ where: scopedTicketWhere({ category: { not: null } }), select: { category: true }, distinct: ["category"], orderBy: { category: "asc" } }),
        prisma.ticket.findMany({ where: scopedTicketWhere(), select: { status: true }, distinct: ["status"], orderBy: { status: "asc" } }),
        prisma.azureWorkItem.findMany({ where: scopedAzureWhere(), select: { workItemType: true }, distinct: ["workItemType"], orderBy: { workItemType: "asc" } }),
        prisma.azureWorkItem.findMany({ where: scopedAzureWhere(), select: { state: true }, distinct: ["state"], orderBy: { state: "asc" } }),
        prisma.azureWorkItem.findMany({ where: scopedAzureWhere({ deliveredVersion: { not: null } }), select: { deliveredVersion: true }, distinct: ["deliveredVersion"] }),
      ]);
      return response.json({
        clients: SIMER_CLIENTS, analysts: SUPPORT_ANALYSTS,
        categories: categories.flatMap(item => item.category ? [item.category] : []),
        ticketStatuses: statuses.map(item => item.status),
        workItemTypes: workItems.map(item => item.workItemType),
        azureStates: states.map(item => item.state),
        versions: [...new Set(versions.flatMap(item => deliveryVersions(item.deliveredVersion)))]
          .sort((a, b) => b.localeCompare(a, "pt-BR", { numeric: true })),
      });
    } catch (error) {
      console.error("[reports:filters]", error);
      return response.status(500).json({ message: "Não foi possível carregar os filtros dos relatórios." });
    }
  };

  public preview = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "json");
  public excelFile = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "xlsx");
  public pdfFile = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "pdf");

  private async generate(request: AuthenticatedRequest, response: Response, format: "json" | "xlsx" | "pdf") {
    if (!request.auth?.userId) return response.status(401).json({ message: "Usuário não autenticado." });
    const scope = request.params.scope;
    if (typeof scope !== "string" || !Object.hasOwn(managementReportTitles, scope)) {
      return response.status(404).json({ message: "Relatório não encontrado." });
    }

    const read = (key: string) => {
      const value = request.query[key];
      return typeof value === "string" ? value.trim().slice(0, 180) : undefined;
    };
    const from = coordinationDateBoundary(read("from"));
    const to = coordinationDateBoundary(read("to"), true);
    if (!from || !to || from < OPERATIONAL_SCOPE_START || from > to || to.getTime() - from.getTime() > dateLimit) {
      return response.status(400).json({ message: "Informe um período válido desde 01/01/2026, com até 10 anos." });
    }
    const audience = read("audience") || "internal";
    if (format === "pdf" && audience !== "internal" && audience !== "client") {
      return response.status(400).json({ message: "Selecione a edição para Diretoria e Coordenação ou para o cliente." });
    }
    const filters = Object.fromEntries(filterKeys.flatMap(key => {
      const value = read(key);
      return value ? [[key, value]] : [];
    })) as ReportFilters;

    try {
      const report = await managementReport({ scope: scope as ReportScope, from, to, filters });
      response.setHeader("Cache-Control", "no-store");
      if (format === "json") return response.json({
        ...report,
        tables: report.tables.map(table => ({ ...table, count: table.rows.length, rows: table.rows.slice(0, 120) })),
        details: report.details.map(table => ({ ...table, count: table.rows.length, rows: table.rows.slice(0, 40) })),
      });

      const file = format === "xlsx" ? await exportManagementWorkbook(report) : exportManagementPdf(report, audience === "client");
      const profile = format === "pdf" && audience === "client" ? "-cliente" : "";
      const fileName = "techlead-hub-" + scope + profile + "-" + report.from + "-" + report.to + "." + format;
      response.setHeader("Content-Type", format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf");
      response.setHeader("Content-Disposition", 'attachment; filename="' + fileName + '"');
      return response.send(file);
    } catch (error) {
      console.error("[reports:" + scope + ":" + format + "]", error);
      return response.status(500).json({ message: "Não foi possível gerar o relatório selecionado. Tente novamente." });
    }
  }
}

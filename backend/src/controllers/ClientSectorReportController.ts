import { sectorData, sectorReport, type Analytics } from "../services/ImplementationAnalytics";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { coordinationDateBoundary } from "../domain/CoordinationPeriod";
import { OPERATIONAL_SCOPE_START, resolveProductionClient } from "../domain/OperationalScope";
import { ClientSectorReportService } from "../services/ClientSectorReportService";
import { exportClientSectorExecutivePdf } from "../services/ClientSectorExecutivePdf";
import { exportSectorWorkbook } from "../services/ClientSectorReportExport";

const dateLimit = 3660 * 86_400_000;
const read = (query: AuthenticatedRequest["query"], key: string) => typeof query[key] === "string" ? query[key].trim() : "";

export class ClientSectorReportController {
  private readonly service = new ClientSectorReportService();

  options = async (request: AuthenticatedRequest, response: Response) => {
    const data: Analytics | undefined = response.locals.analytics;
    const selected = read(request.query, "client");
    const client = data ? data.clients.find(c=>c===selected) : resolveProductionClient(selected);
    if (!client) return response.status(400).json({ message: "Selecione um cliente da carteira SIMER." });
    return response.json(data ? {sectors:sectorData(data,client).sectors} : await this.service.options(client));
  };

  preview = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "json");
  excel = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "xlsx");
  pdf = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "pdf");

  private async generate(request: AuthenticatedRequest, response: Response, format: "json" | "xlsx" | "pdf") {
    const data: Analytics | undefined = response.locals.analytics;
    const selected = read(request.query, "client");
    const client = data ? data.clients.find(c=>c===selected) : resolveProductionClient(selected);
    const sector = read(request.query, "sector");
    const from = read(request.query, "from");
    const to = read(request.query, "to");
    const start = coordinationDateBoundary(from);
    const end = coordinationDateBoundary(to, true);
    if (!client || !sector || sector.length > 180) {
      return response.status(400).json({ message: "Selecione um cliente da carteira SIMER e um setor ou serviço." });
    }
    if (!start || !end || start < OPERATIONAL_SCOPE_START || start > end || end.getTime() - start.getTime() > dateLimit) {
      return response.status(400).json({ message: "Informe um período válido desde 01/01/2026, com até 10 anos." });
    }
    if (format === "pdf" && request.query.audience !== undefined && request.query.audience !== "internal") {
      return response.status(400).json({ message: "O PDF está disponível para Diretoria e Coordenação." });
    }
    const params = {client,sector,from,to};
    const report = data ? await sectorReport(data,params) : await this.service.report(params);
    if (!report) return response.status(400).json({ message: "O setor ou serviço informado não foi identificado para esse cliente. Atualize os filtros." });
    if (format === "json") return response.json(report);

    const file = format === "pdf" ? exportClientSectorExecutivePdf(report) : await exportSectorWorkbook(report);
    const profile = format === "pdf" ? "diretoria-coordenacao" : "base-interna";
    const name = `techlead-hub-${data ? data.phase+"-" : ""}diagnostico-setorial-${profile}-${from}-${to}.${format}`;
    response.setHeader("Content-Type", format === "pdf"
      ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    return response.send(file);
  }
}

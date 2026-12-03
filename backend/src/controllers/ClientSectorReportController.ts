import type { Response } from "express";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { coordinationDateBoundary } from "../domain/CoordinationPeriod";
import { OPERATIONAL_SCOPE_START, resolveSimerClient } from "../domain/OperationalScope";
import { ClientSectorReportService } from "../services/ClientSectorReportService";
import { exportSectorPdf, exportSectorWorkbook } from "../services/ClientSectorReportExport";

const dateLimit = 3660 * 86_400_000;
const read = (query: AuthenticatedRequest["query"], key: string) => typeof query[key] === "string" ? query[key].trim() : "";

export class ClientSectorReportController {
  private readonly service = new ClientSectorReportService();

  options = async (request: AuthenticatedRequest, response: Response) => {
    const client = resolveSimerClient(read(request.query, "client"));
    if (!client) return response.status(400).json({ message: "Selecione um cliente da carteira SIMER." });
    return response.json(await this.service.options(client));
  };

  preview = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "json");
  excel = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "xlsx");
  pdf = (request: AuthenticatedRequest, response: Response) => this.generate(request, response, "pdf");

  private async generate(request: AuthenticatedRequest, response: Response, format: "json" | "xlsx" | "pdf") {
    const client = resolveSimerClient(read(request.query, "client"));
    const sector = read(request.query, "sector");
    const from = read(request.query, "from");
    const to = read(request.query, "to");
    const start = coordinationDateBoundary(from);
    const end = coordinationDateBoundary(to, true);
    const audience = read(request.query, "audience") || "internal";
    if (!client || !sector || sector.length > 180) {
      return response.status(400).json({ message: "Selecione um cliente da carteira SIMER e um setor." });
    }
    if (!start || !end || start < OPERATIONAL_SCOPE_START || start > end || end.getTime() - start.getTime() > dateLimit) {
      return response.status(400).json({ message: "Informe um período válido desde 01/01/2026, com até 10 anos." });
    }
    if (format === "pdf" && audience !== "internal" && audience !== "client") {
      return response.status(400).json({ message: "Selecione a versão para diretoria e coordenação ou para o cliente." });
    }
    const report = await this.service.report({ client, sector, from, to });
    if (!report) return response.status(400).json({ message: "O setor informado não foi identificado para esse cliente. Atualize os filtros." });
    if (format === "json") return response.json(report);

    const target = audience === "client" ? "cliente" : "diretoria-coordenacao";
    const file = format === "pdf" ? exportSectorPdf(report, target === "cliente") : await exportSectorWorkbook(report);
    const profile = format === "pdf" ? target : "base-interna";
    const name = `techlead-hub-diagnostico-setorial-${profile}-${from}-${to}.${format}`;
    response.setHeader("Content-Type", format === "pdf"
      ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    return response.send(file);
  }
}

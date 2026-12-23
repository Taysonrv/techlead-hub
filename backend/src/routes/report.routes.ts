import {
  Router,
} from "express";

import {
  ReportController,
} from "../controllers/ReportController";
import { ClientSectorReportController } from "../controllers/ClientSectorReportController";
import { requirePermission } from "../middlewares/roleMiddleware";

export const reportEndpoints = Router();
const controller = new ReportController();
const clientSector = new ClientSectorReportController();

reportEndpoints.get("/client-sector/options", clientSector.options);
reportEndpoints.get("/client-sector", clientSector.preview);
reportEndpoints.get("/client-sector.xlsx", clientSector.excel);
reportEndpoints.get("/client-sector.pdf", clientSector.pdf);

reportEndpoints.get(
  "/filters",
  controller.filters,
);

reportEndpoints.get(
  "/:scope.xlsx",
  controller.excelFile,
);

reportEndpoints.get(
  "/:scope.pdf",
  controller.pdfFile,
);

reportEndpoints.get("/:scope", controller.preview);

export const reportRoutes = Router();
reportRoutes.use(requirePermission("reports"),reportEndpoints);

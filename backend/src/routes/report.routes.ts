import {
  Router,
} from "express";

import {
  ReportController,
} from "../controllers/ReportController";
import { ClientSectorReportController } from "../controllers/ClientSectorReportController";
import { requirePermission } from "../middlewares/roleMiddleware";

const reportRoutes =
  Router();

const controller =
  new ReportController();

const clientSector = new ClientSectorReportController();

reportRoutes.use(requirePermission("reports"));

reportRoutes.get("/client-sector/options", clientSector.options);
reportRoutes.get("/client-sector", clientSector.preview);
reportRoutes.get("/client-sector.xlsx", clientSector.excel);
reportRoutes.get("/client-sector.pdf", clientSector.pdf);

reportRoutes.get(
  "/filters",
  controller.filters,
);

reportRoutes.get(
  "/:scope.xlsx",
  controller.excelFile,
);

reportRoutes.get(
  "/:scope.pdf",
  controller.pdfFile,
);

reportRoutes.get("/:scope", controller.preview);

export {
  reportRoutes,
};

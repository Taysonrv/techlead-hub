import { Router } from "express";
import { parseHubUsageRange, parseUsageSample } from "../domain/HubUsage";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";
import { requireRoles } from "../middlewares/roleMiddleware";
import { createHubUsageWorkbook, getHubUsageReport, recordHubUsage } from "../services/HubUsageService";

export const hubUsageRoutes = Router();

hubUsageRoutes.post("/activity", async (request: AuthenticatedRequest, response) => {
  if (!request.auth) return response.status(401).json({ message: "Autenticação necessária." });
  const sample = parseUsageSample(request.body);
  if (!sample) return response.status(400).json({ message: "Sinal de uso inválido." });
  await recordHubUsage(request.auth, sample);
  return response.sendStatus(204);
});

hubUsageRoutes.get("/report", requireRoles("ADMIN"), async (request, response) => {
  const range = parseHubUsageRange(request.query.from, request.query.to, request.query.userId);
  if (!range) return response.status(400).json({ message: "Confira as datas e o usuário selecionado." });
  response.setHeader("Cache-Control", "no-store");
  return response.json(await getHubUsageReport(range));
});

hubUsageRoutes.get("/report.xlsx", requireRoles("ADMIN"), async (request, response) => {
  const range = parseHubUsageRange(request.query.from, request.query.to, request.query.userId);
  if (!range) return response.status(400).json({ message: "Confira as datas e o usuário selecionado." });
  const workbook = await createHubUsageWorkbook(range);
  response.setHeader("Cache-Control", "no-store");
  response.attachment(`uso-do-hub-${range.from}-${range.to}.xlsx`);
  return response.send(workbook);
});

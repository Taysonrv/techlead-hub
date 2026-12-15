import { Router } from "express";
import { WorkspaceController } from "../controllers/WorkspaceController";
import { requirePermission, requireRoles } from "../middlewares/roleMiddleware";

const workspaceRoutes = Router();
const controller = new WorkspaceController();

workspaceRoutes.get("/my-operation", requirePermission("my-operation"), controller.myOperation);
workspaceRoutes.get("/my-operation/tickets/:id", requirePermission("my-operation"), controller.ticketDetail);
workspaceRoutes.patch("/my-operation/tickets/:id/status", requirePermission("my-operation"), controller.updateTicketStatus);
workspaceRoutes.get("/technical-leadership", requirePermission("technical-leadership"), controller.technicalLeadership);
workspaceRoutes.get("/analyst-time-productivity", requirePermission("performance"), controller.analystTimeProductivity);
workspaceRoutes.get("/data-quality", requirePermission("data-quality"), controller.dataQuality);
workspaceRoutes.get("/data-quality/weekly-review", requirePermission("data-quality"), controller.weeklyQualityReview);
workspaceRoutes.get("/data-quality/weekly-review/schedule", requirePermission("data-quality"), controller.weeklyQualitySchedule);
workspaceRoutes.put("/data-quality/weekly-review/schedule", requirePermission("data-quality"),
  requireRoles("ADMIN", "COORDENADOR"), controller.updateWeeklyQualitySchedule);

workspaceRoutes.get("/data-quality/weekly-review/my-schedule", requirePermission("data-quality"), controller.personalQualitySchedule);
workspaceRoutes.put("/data-quality/weekly-review/my-schedule", requirePermission("data-quality"), controller.updatePersonalQualitySchedule);
workspaceRoutes.delete("/data-quality/weekly-review/my-schedule", requirePermission("data-quality"), controller.resetPersonalQualitySchedule);

export { workspaceRoutes };

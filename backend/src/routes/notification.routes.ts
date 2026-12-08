import {
  Router,
} from "express";

import {
  NotificationController,
} from "../controllers/NotificationController";

import { requirePermission } from "../middlewares/roleMiddleware";
import { prisma } from "../database/prisma";
import { solutionSlaQueue } from "../services/SolutionSlaAlertService";
import type { AuthenticatedRequest } from "../middlewares/authMiddleware";

const notificationRoutes = Router();
const controller = new NotificationController();

notificationRoutes.get("/", controller.list);
notificationRoutes.get("/solution-sla", requirePermission("attention"), async (request: AuthenticatedRequest, response) => {
  const user = await prisma.user.findUnique({
    where: { id: request.auth!.userId }, select: { role: true, name: true, movideskOwnerName: true },
  });
  if (!user) return response.sendStatus(401);
  return response.json(await solutionSlaQueue(user));
});
notificationRoutes.get("/meetings", controller.listMeetingReminders);
notificationRoutes.post("/read", controller.markRead);
notificationRoutes.put("/preferences", controller.savePreferences);

export {
  notificationRoutes,
};

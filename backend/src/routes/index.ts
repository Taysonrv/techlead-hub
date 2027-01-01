import { supportIndicators, supportHours } from "../services/SupportIndicatorsService";
import { requirePermission } from "../middlewares/roleMiddleware";
import { implementationRoutes, implementationBoundary } from "./implementation.routes";
import { prisma } from "../database/prisma";
import {
  Router,
} from "express";

import {
  HealthController,
} from "../controllers/HealthController";

import {
  ReadinessController,
} from "../controllers/ReadinessController";

import {
  DashboardController,
} from "../controllers/DashboardController";

import {
  authMiddleware,
} from "../middlewares/authMiddleware";
import { requireAnyPermission } from "../middlewares/routinePermissionMiddleware";

import importRoutes from "./import.routes";

import authRoutes from "./auth.routes";

import userRoutes from "./user.routes";

import {
  azureDevOpsRoutes,
} from "./azure-devops.routes";

import {
  azureWorkItemRoutes,
} from "./azure-work-items.routes";

import {
  azureSyncRoutes,
} from "./azure-sync.routes";

import {
  syncCenterRoutes,
} from "./sync-center.routes";

import {
  reportRoutes,
} from "./report.routes";

import {
  notificationRoutes,
} from "./notification.routes";

import {
  workspaceRoutes,
} from "./workspace.routes";
import { globalRoutes } from "./global.routes";
import { knowledgeRoutes } from "./knowledge.routes";
import { systemSettingsRoutes } from "./system-settings.routes";
import { sessionRoutes } from "./session.routes";
import { hubUsageRoutes } from "./hub-usage.routes";
import { movideskRoutes } from "./movidesk.routes";
import { chatRoutes } from "./chat.routes";
import { coordinationRoutes } from "./coordination.routes";
import { teamResultsMeetingRoutes } from "./team-results-meetings.routes";
import { leadershipOkrRoutes } from "./leadership-okr.routes";
import { simerMapRoutes } from "./simer-map.routes";
import { knownProblemRoutes } from "./known-problems.routes";
import { intelligenceRoutes } from "./intelligence.routes";
import { publicEnrichmentRoutes } from "./public-enrichment.routes";
import { cooperativeNewsRoutes } from "./cooperative-news.routes";
import { integrationDiagnosticsRoutes } from "./integration-diagnostics.routes";

/* =========================================================
   ROUTER
========================================================= */

const routes =
  Router();

const health =
  new HealthController();

const readiness =
  new ReadinessController();

const dashboard =
  new DashboardController();

/* =========================================================
   ROTAS PÚBLICAS
========================================================= */

routes.get(
  "/health",
  health.index,
);

routes.get(
  "/health/ready",
  readiness.index,
);

routes.use(
  "/api/auth",
  authRoutes,
);

routes.use("/api/public-news", cooperativeNewsRoutes);

/* =========================================================
   ÁREA AUTENTICADA

   Todas as rotas registradas abaixo deste ponto passam pelo
   authMiddleware.
========================================================= */

routes.use(
  "/api",
  authMiddleware,
);

routes.use("/api/implementation", implementationRoutes);
routes.use("/api", implementationBoundary);
routes.use("/api/global", globalRoutes);
routes.use("/api/knowledge", knowledgeRoutes);
routes.use("/api/system-settings", systemSettingsRoutes);
routes.use("/api/sessions", sessionRoutes);
routes.use("/api/hub-usage", hubUsageRoutes);
routes.use("/api/chat", chatRoutes);
routes.use("/api/coordination", coordinationRoutes);
routes.use("/api/team-results/meetings", teamResultsMeetingRoutes);
routes.get("/api/dashboard/support-hours", requirePermission("performance"), async (_request, response, next) => {
  try {
    response.set("Cache-Control", "private, no-store").json(await supportHours());
  } catch (error) { next(error); }
});
routes.get("/api/support-indicators", requirePermission("management"), async (_request, response, next) => {
  try {
    response.set("Cache-Control", "private, no-store").json(await supportIndicators());
  } catch (error) { next(error); }
});
routes.use("/api/leadership/okrs", leadershipOkrRoutes);
routes.use("/api/simer-map", simerMapRoutes);
routes.use("/api/known-problems", knownProblemRoutes);
routes.use("/api/intelligence", intelligenceRoutes);
routes.use("/api/public-enrichment", publicEnrichmentRoutes);
routes.use("/api/integration-diagnostics", integrationDiagnosticsRoutes);

/* =========================================================
   ADMINISTRAÇÃO DE USUÁRIOS
========================================================= */

routes.use(
  "/api/users",
  userRoutes,
);

/* =========================================================
   DASHBOARD
========================================================= */

routes.get(
  "/api/dashboard/summary",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.summary,
);

routes.get(
  "/api/dashboard/categories",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.categories,
);

routes.get(
  "/api/dashboard/classifications",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.classifications.bind(dashboard),
);

routes.get(
  "/api/dashboard/attention",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.attention,
);

routes.get(
  "/api/dashboard/owners",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.owners,
);

routes.get(
  "/api/dashboard/clients",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.clients,
);

routes.get(
  "/api/dashboard/trends",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.trends,
);

routes.get(
  "/api/dashboard/tickets",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.tickets,
);

routes.get(
  "/api/dashboard/source-freshness",
  requireAnyPermission("dashboard"),
  async (_request, response) => {
    const [movidesk, azure] = await Promise.all([
      prisma.importRun.findFirst({
        where: { source: "MOVIDESK_API", status: "SUCCESS", finishedAt: { not: null } },
        orderBy: { finishedAt: "desc" },
        select: { finishedAt: true },
      }),
      prisma.azureSyncRun.findFirst({
        where: { status: "SUCCESS", finishedAt: { not: null } },
        orderBy: { finishedAt: "desc" },
        select: { finishedAt: true },
      }),
    ]);
    const stale = (finishedAt: Date | null | undefined, interval: string | undefined, fallback: number) => {
      const minutes = Number(interval);
      return !finishedAt || Date.now() - finishedAt.getTime() > 3 * 60000 * (Number.isFinite(minutes) && minutes > 0 ? minutes : fallback);
    };
    response.json({
      stale: {
        movidesk: stale(movidesk?.finishedAt, process.env.MOVIDESK_SYNC_INTERVAL_MINUTES, 60),
        azure: stale(azure?.finishedAt, process.env.AZURE_SYNC_INTERVAL_MINUTES, 15),
      },
      movidesk: movidesk?.finishedAt ?? null,
      azure: azure?.finishedAt ?? null,
    });
  },
);

routes.get(
  "/api/dashboard/pending-tickets",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.pendingTickets,
);

routes.get(
  "/api/dashboard/tickets/:id/analytics",
  requireAnyPermission("dashboard", "tickets", "attention", "clients", "performance", "coordination"),
  dashboard.ticketAnalytics,
);

/* =========================================================
   IMPORTAÇÃO DE DADOS
========================================================= */

routes.use(
  "/api",
  importRoutes,
);

/* =========================================================
   AZURE DEVOPS - INTEGRAÇÃO / SINCRONIZAÇÃO

   Rotas existentes responsáveis pelas operações de
   integração com o Azure DevOps.
========================================================= */

routes.use(
  "/api/azure-devops",
  azureDevOpsRoutes,
);

/* =========================================================
   AZURE DEVOPS - MONITORAMENTO DA SINCRONIZAÇÃO

   Consulta configuração e histórico persistido em
   AzureSyncRun.

   Não dispara sincronização.

   Endpoint:
   GET /api/azure-sync/status
========================================================= */

routes.use(
  "/api/azure-sync",
  azureSyncRoutes,
);

/* =========================================================
   CENTRAL DE SINCRONIZAÇÕES
========================================================= */

routes.use(
  "/api/sync-center",
  syncCenterRoutes,
);

routes.use(
  "/api/movidesk",
  movideskRoutes,
);

/* =========================================================
   RELATÓRIOS GERENCIAIS
========================================================= */

routes.use(
  "/api/reports",
  reportRoutes,
);

routes.use(
  "/api/notifications",
  notificationRoutes,
);

routes.use(
  "/api/workspace",
  workspaceRoutes,
);

/* =========================================================
   AZURE DEVOPS - CONSULTA LOCAL

   Consulta os Work Items previamente sincronizados no
   PostgreSQL. Nenhuma chamada ao Azure é realizada por
   estas rotas.
========================================================= */

routes.use(
  "/api/azure-work-items",
  azureWorkItemRoutes,
);

/* =========================================================
   EXPORT
========================================================= */

export default routes;

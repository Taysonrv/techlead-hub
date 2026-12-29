import { prepareKnownProblems } from "./services/KnownProblemSync";
import { readPortfolio } from "./services/ImplementationService";
import {
  prisma,
} from "./database/prisma";

import {
  AzureDevOpsSyncScheduler,
} from "./jobs/AzureDevOpsSyncScheduler";
import { MovideskSyncScheduler } from "./jobs/MovideskSyncScheduler";
import { MovideskReferenceSyncScheduler } from "./jobs/MovideskReferenceSyncScheduler";
import { MovideskEnrichmentScheduler } from "./jobs/MovideskEnrichmentScheduler";
import { MovideskTeamsAlertScheduler } from "./jobs/MovideskTeamsAlertScheduler";
import { TeamsWorkflowScheduler } from "./jobs/TeamsWorkflowScheduler";
import { WeeklyQualityReviewScheduler } from "./jobs/WeeklyQualityReviewScheduler";

import {
  ensureApplicationSchema,
} from "./database/applicationSchema";
import { systemConfigurationService } from "./services/SystemConfigurationService";
import type { Server } from "node:http";
import type { Express } from "express";

/* =========================================================
   CONFIGURAÇÃO
========================================================= */

const DEFAULT_PORT =
  3333;

const HOST =
  process.env.HOST?.trim() ||
  "127.0.0.1";

const rawPort =
  process.env.PORT?.trim();

const parsedPort =
  rawPort &&
  /^\d+$/.test(
    rawPort,
  )
    ? Number(
        rawPort,
      )
    : DEFAULT_PORT;

const PORT =
  Number.isSafeInteger(
    parsedPort,
  ) &&
  parsedPort > 0 &&
  parsedPort <= 65535
    ? parsedPort
    : DEFAULT_PORT;

/* =========================================================
   SERVIDOR
========================================================= */

let azureSyncScheduler: AzureDevOpsSyncScheduler | undefined;
let movideskSyncScheduler: MovideskSyncScheduler | undefined;
let movideskReferenceSyncScheduler: MovideskReferenceSyncScheduler | undefined;
let movideskEnrichmentScheduler: MovideskEnrichmentScheduler | undefined;
let movideskTeamsAlertScheduler: MovideskTeamsAlertScheduler | undefined;
let teamsWorkflowScheduler: TeamsWorkflowScheduler | undefined;
let weeklyQualityReviewScheduler: WeeklyQualityReviewScheduler | undefined;

let server: Server | undefined;
let databaseRecoveryTimer: NodeJS.Timeout | undefined;
let schedulersStarted = false;
let databaseRecoveryAttempts = 0;

function startSchedulers() {
  if (schedulersStarted) return;
  void prepareKnownProblems();
  if (process.env.APP_INTEGRATIONS_CONFIG_STATUS === "ready") {
    void systemConfigurationService.shareWeatherApiKeyFromEnvironment()
      .then(shared => { if (shared) console.log("[weather] Chave do ambiente salva na configuração compartilhada."); })
      .catch(() => console.warn("[weather] Não foi possível compartilhar a chave do ambiente. Confira a chave de configuração do Hub e o acesso à WeatherAPI."));
  }
  azureSyncScheduler = new AzureDevOpsSyncScheduler();
  movideskSyncScheduler = new MovideskSyncScheduler();
  movideskReferenceSyncScheduler = new MovideskReferenceSyncScheduler();
  movideskEnrichmentScheduler = new MovideskEnrichmentScheduler();
  movideskTeamsAlertScheduler = new MovideskTeamsAlertScheduler();
  teamsWorkflowScheduler = new TeamsWorkflowScheduler();
  weeklyQualityReviewScheduler = new WeeklyQualityReviewScheduler();
  azureSyncScheduler.start();
  movideskSyncScheduler.start();
  movideskReferenceSyncScheduler.start();
  movideskEnrichmentScheduler.start();
  movideskTeamsAlertScheduler.start();
  teamsWorkflowScheduler.start();
  weeklyQualityReviewScheduler.start();
  schedulersStarted = true;
}

function scheduleDatabaseRecovery() {
  if (databaseRecoveryTimer || shuttingDown) return;
  const delay = Math.min(60_000, 5_000 * Math.pow(2, Math.min(databaseRecoveryAttempts, 4)));
  databaseRecoveryTimer = setTimeout(async () => {
    databaseRecoveryTimer = undefined;
    try {
      await prisma.$queryRaw`SELECT 1`;
      process.env.APP_DATABASE_READY = "true";
      await readPortfolio();
      databaseRecoveryAttempts = 0;
      try {
        await systemConfigurationService.loadIntoEnvironment();
      } catch (configurationError) {
        // O PostgreSQL está pronto: falha de descriptografia exige intervenção
        // administrativa, mas não deve simular uma indisponibilidade do banco.
        console.warn("[server] Banco recuperado; credenciais de integração incompatíveis. Confira SYSTEM_CONFIG_KEY/JWT_SECRET.", configurationError instanceof Error ? configurationError.name : "erro desconhecido");
        process.env.APP_INTEGRATIONS_CONFIG_STATUS = "unreadable";
      }
      console.log("[server] PostgreSQL recuperado; schedulers serão retomados quando configurados.");
      startSchedulers();
    } catch {
      process.env.APP_DATABASE_READY = "false";
      databaseRecoveryAttempts += 1;
      if (databaseRecoveryAttempts === 1 || databaseRecoveryAttempts % 5 === 0) {
        console.warn(`[server] PostgreSQL ainda indisponível; nova tentativa automática em até 60s. | tentativa=${databaseRecoveryAttempts}`);
      }
      scheduleDatabaseRecovery();
    }
  }, delay);
  databaseRecoveryTimer.unref();
}

function assertPrismaClientUpToDate() {
  // Estas entidades foram adicionadas junto ao calendário, alertas e outbox Teams.
  // O tsx executa TypeScript sem regenerar o Prisma Client após um git pull.
  // Uma geração antiga deixaria prisma.calendarMeeting como undefined e
  // causaria erros findMany repetidos em calendário e notificações.
  const workflowOutbox = (prisma as unknown as Record<string, unknown>).teamsWorkflowOutbox as { findMany?: unknown } | undefined;
  if (
    typeof prisma.calendarMeeting?.findMany !== "function" ||
    typeof prisma.calendarMeetingParticipant?.findMany !== "function" ||
    typeof prisma.teamsAlertOutbox?.findMany !== "function" ||
    typeof prisma.weeklyQualityReviewRun?.findFirst !== "function" ||
    typeof prisma.weeklyQualityReviewDigest?.findFirst !== "function" ||
    typeof workflowOutbox?.findMany !== "function"
  ) {
    throw new Error(
      "[prisma] Prisma Client desatualizado para reuniões, alertas Teams ou revisão semanal. " +
      "Execute 'npm run prisma:generate' na pasta backend, " +
      "confira as migrações com 'npm run prisma:migrate:deploy' " +
      "e reinicie o servidor.",
    );
  }
}

async function start() {
  assertPrismaClientUpToDate();
  let databaseReady = false;
  try {
    await ensureApplicationSchema();
    await readPortfolio();
    databaseReady = true;
    process.env.APP_DATABASE_READY = "true";
    try {
      await systemConfigurationService.loadIntoEnvironment();
    } catch (configurationError) {
      // Credenciais criptografadas incompatíveis não significam falha de PostgreSQL.
      // Nunca registre os valores nem a chave usados na descriptografia.
      console.error("[server] Não foi possível carregar configurações seguras; banco permanece disponível. Verifique a chave de criptografia da instalação.", configurationError instanceof Error ? configurationError.name : "erro desconhecido");
      process.env.APP_INTEGRATIONS_CONFIG_STATUS = "unreadable";
    }
  } catch (error) {
    process.env.APP_DATABASE_READY = "false";
    process.env.APP_INTEGRATIONS_CONFIG_STATUS = "unknown";
    console.error("[server] Banco indisponível na inicialização; API subirá em modo degradado:", error);
  }

  /*
   * O HTTP permanece disponível mesmo se o banco estiver temporariamente
   * indisponível. Isso permite health-check, diagnóstico e recuperação sem
   * transformar uma indisponibilidade do PostgreSQL em falha de processo.
   */
  // Desktop installations can share the same PostgreSQL database.
  setInterval(() => {
    if (process.env.APP_DATABASE_READY === "true") void readPortfolio().catch(() =>
      console.warn("[implantação] Não foi possível atualizar a carteira."));
  }, 60_000).unref();
  const appModule = await import("./app.js");
  const exported = appModule.default as unknown as { default?: Express };
  const app = (exported.default ?? exported) as Express;

  server = app.listen(
    PORT,
    HOST,
    () => {
      console.log(
        `🚀 TechLead Hub rodando em http://${HOST}:${PORT}`,
      );

      /*
       * O scheduler inicia somente depois que o servidor
       * HTTP está efetivamente ouvindo.
       */
      if (databaseReady) startSchedulers();
      else {
        console.warn("[server] Integrações em modo degradado enquanto o PostgreSQL estiver indisponível.");
        scheduleDatabaseRecovery();
      }
    },
  );
}

void start().catch((error) => {
  console.error("[server] Falha fatal ao iniciar o servidor:", error);
  process.exit(1);
});

/* =========================================================
   ENCERRAMENTO SEGURO
========================================================= */

let shuttingDown =
  false;

async function shutdown(
  signal:
    string,
): Promise<void> {
  if (
    shuttingDown
  ) {
    return;
  }

  shuttingDown =
    true;

  console.log(
    `[server] Encerramento solicitado (${signal}).`,
  );

  if (databaseRecoveryTimer) clearTimeout(databaseRecoveryTimer);
  databaseRecoveryTimer = undefined;
  azureSyncScheduler?.stop();
  movideskSyncScheduler?.stop();
  movideskReferenceSyncScheduler?.stop();
  movideskEnrichmentScheduler?.stop();
  movideskTeamsAlertScheduler?.stop();
  teamsWorkflowScheduler?.stop();
  weeklyQualityReviewScheduler?.stop();

  try {
    if (server) {
      const currentServer = server;
      await new Promise<void>(
        (
          resolve,
          reject,
        ) => {
          currentServer.close(
          (error) => {
            if (
              error
            ) {
              reject(
                error,
              );

              return;
            }

            resolve();
          },
          );
        },
      );
    }
  } catch (
    error
  ) {
    console.error(
      "[server] Erro ao encerrar o servidor HTTP:",
      error,
    );
  }

  try {
    await prisma.$disconnect();
  } catch (
    error
  ) {
    console.error(
      "[server] Erro ao desconectar o Prisma:",
      error,
    );
  }

  console.log(
    "[server] TechLead Hub encerrado.",
  );

  process.exit(
    0,
  );
}

process.on(
  "SIGINT",
  () => {
    void shutdown(
      "SIGINT",
    );
  },
);

process.on(
  "SIGTERM",
  () => {
    void shutdown(
      "SIGTERM",
    );
  },
);

process.on(
  "uncaughtException",
  (
    error,
  ) => {
    console.error(
      "[server] Exceção não tratada:",
      error,
    );

    void shutdown(
      "uncaughtException",
    );
  },
);

process.on(
  "unhandledRejection",
  (
    reason,
  ) => {
    console.error(
      "[server] Promise rejeitada sem tratamento:",
      reason,
    );

    void shutdown(
      "unhandledRejection",
    );
  },
);

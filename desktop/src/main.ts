import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  Notification,
  dialog,
  ipcMain,
  nativeImage,
  safeStorage,
  screen,
  shell,
} from "electron";

import {
  spawn,
} from "node:child_process";

import type {
  ChildProcess,
} from "node:child_process";

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import net from "node:net";

import {
  autoUpdater,
} from "electron-updater";

import type {
  AppUpdater,
  ProgressInfo,
  UpdateInfo,
} from "electron-updater";

import { enableWindowFullscreen } from "./window/fullscreen.js";

import {
  compareAppVersions,
  findBestUpdateRelease,
} from "./update-discovery.js";

import type {
  GitHubRelease,
} from "./update-discovery.js";

import {
  PROVISIONED_DATABASE_URL,
} from "./provisioned-config.js";

import {
  parseEnvironmentValue,
  selectSystemConfigKey,
} from "./configuration/environment.js";

/* =========================================================
   CONFIGURAÇÕES
========================================================= */

const APP_NAME =
  "TechLead Hub";

const APP_USER_MODEL_ID =
  "com.aliare.techleadhub";

const BACKEND_HOST =
  "127.0.0.1";

const BACKEND_PORT =
  3333;

/*
 * O Desktop continua autossuficiente e usa o backend empacotado por padrão.
 * O servidor Web central só é ativado quando a implantação definir
 * TECHLEAD_HUB_SERVER_URL explicitamente.
 */
const CONFIGURED_SERVER_URL =
  process.env.TECHLEAD_HUB_SERVER_URL?.trim().replace(/\/$/, "") ?? "";
const USE_CENTRAL_SERVER = Boolean(CONFIGURED_SERVER_URL);
const APP_URL = USE_CENTRAL_SERVER
  ? CONFIGURED_SERVER_URL
  : `http://${BACKEND_HOST}:${BACKEND_PORT}`;

const HEALTH_URL =
  `${APP_URL}/health`;

/*
 * Endpoint público e mínimo de readiness.
 *
 * O /health confirma que o processo HTTP está online.
 * O /health/ready confirma, adicionalmente, que o Prisma
 * consegue executar uma consulta no PostgreSQL.
 *
 * Não usamos endpoints do dashboard aqui porque toda a área
 * /api é autenticada.
 */
const READY_URL =
  `${APP_URL}/health/ready`;

const BACKEND_START_TIMEOUT =
  60_000;

const DATABASE_READY_TIMEOUT =
  60_000;

const STARTUP_LOG_FILENAME = "startup.log";
const STARTUP_LOG_MAX_BYTES = 2 * 1024 * 1024;
const STARTUP_LOG_TAIL_LINES = 160;

const HEALTH_CHECK_INTERVAL =
  400;

const HTTP_REQUEST_TIMEOUT =
  1_500;

/*
 * Arquivo legado das versões anteriores.
 *
 * Ele permanece somente para migração automática.
 * DATABASE_URL e JWT_SECRET não são mais persistidos aqui.
 */
const CONFIG_FILENAME =
  "config.env";

/*
 * Arquivo persistente com os valores criptografados pelo
 * safeStorage do Electron.
 *
 * No Windows, o Electron usa a proteção nativa do sistema
 * operacional para manter os segredos vinculados ao usuário.
 */
const SECURE_CONFIG_FILENAME =
  "secure-config.json";

const IS_PRERELEASE =
  app.getVersion().includes("-");

const UPDATE_CHANNEL =
  IS_PRERELEASE
    ? "beta"
    : "latest";

const UPDATE_CHECK_DELAY =
  5_000;

const UPDATE_REPOSITORY = {
  owner: "Taysonrv",
  repo: "techlead-hub-releases",
} as const;

const UPDATE_MANIFEST =
  IS_PRERELEASE
    ? "beta.yml"
    : "latest.yml";

const RELEASE_DISCOVERY_TIMEOUT =
  8_000;

/* =========================================================
   TIPOS DE ATUALIZAÇÃO
========================================================= */

type UpdateStatus =
  | "idle"
  | "disabled"
  | "checking"
  | "available"
  | "not-available"
  | "downloading"
  | "downloaded"
  | "error";

type UpdateState = {
  status: UpdateStatus;

  currentVersion: string;

  availableVersion:
    | string
    | null;

  percent: number;

  transferred: number;

  total: number;

  bytesPerSecond: number;

  message:
    | string
    | null;
};

/* =========================================================
   ESTADO
========================================================= */

let mainWindow:
  | BrowserWindow
  | null = null;

let startupWindow:
  | BrowserWindow
  | null = null;

let setupWindow:
  | BrowserWindow
  | null = null;

let backendProcess:
  | ChildProcess
  | null = null;

let isQuitting =
  false;

let tray: Tray | null = null;
const desktopNotificationTimers = new Map<string, NodeJS.Timeout>();
let startupStatus = "Preparando o TechLead Hub…";
const startupLogTail: string[] = [];

let startedBackendHere =
  false;

let backendRestartTimer: NodeJS.Timeout | null = null;
let backendRestartAttempts = 0;
let backendStopRequested = false;

let updaterConfigured =
  false;

let initialUpdateCheckScheduled =
  false;

let updateState:
  UpdateState = {
    status:
      "idle",

    currentVersion:
      app.getVersion(),

    availableVersion:
      null,

    percent:
      0,

    transferred:
      0,

    total:
      0,

    bytesPerSecond:
      0,

    message:
      null,
  };

/* =========================================================
   AUTO UPDATE
========================================================= */

function getAutoUpdater():
  AppUpdater {
  return autoUpdater;
}

function configureGitHubUpdateFeed() {
  getAutoUpdater().setFeedURL({
    provider: "github",
    owner: UPDATE_REPOSITORY.owner,
    repo: UPDATE_REPOSITORY.repo,
    private: false,
    channel: UPDATE_CHANNEL,
  });
}

function setUpdateState(
  patch:
    Partial<UpdateState>
) {
  updateState = {
    ...updateState,
    ...patch,

    currentVersion:
      app.getVersion(),
  };

  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    !mainWindow.webContents.isDestroyed()
  ) {
    mainWindow.webContents.send(
      "updater:state",
      updateState
    );
  }
}

async function configureDiscoveredUpdateFeed(): Promise<"configured" | "current" | "fallback"> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RELEASE_DISCOVERY_TIMEOUT);

  try {
    const response = await fetch(
      `https://api.github.com/repos/${UPDATE_REPOSITORY.owner}/${UPDATE_REPOSITORY.repo}/releases?per_page=30`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `${APP_NAME}/${app.getVersion()}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: controller.signal,
      },
    );

    if (!response.ok) {
      throw new Error(`GitHub respondeu HTTP ${response.status}.`);
    }

    const releases = await response.json() as GitHubRelease[];
    const candidate = findBestUpdateRelease(releases, app.getVersion());

    if (!candidate) {
      console.log("[updater] Nenhuma versão superior elegível foi localizada.");
      return "current";
    }

    const releaseUrl = `https://github.com/${UPDATE_REPOSITORY.owner}/${UPDATE_REPOSITORY.repo}/releases/download/${encodeURIComponent(candidate.release.tag_name)}/`;
    const updater = getAutoUpdater();

    // Uma RC pode ser promovida para a primeira versão estável. Ao escolher
    // latest.yml, ajustamos também a política do electron-updater para não
    // rejeitar a release estável por ter iniciado no canal beta.
    updater.allowPrerelease = candidate.channel === "beta";
    updater.channel = candidate.channel;
    updater.setFeedURL({
      provider: "generic",
      url: releaseUrl,
      channel: candidate.channel,
    });

    console.log(
      `[updater] Release descoberta: ${candidate.release.tag_name}; canal: ${candidate.channel}; manifesto: ${candidate.manifestName}; feed direto: ${releaseUrl}`,
    );
    return "configured";
  } catch (error) {
    console.warn("[updater] Descoberta explícita indisponível; usando o provedor GitHub.", error);
    configureGitHubUpdateFeed();
    return "fallback";
  } finally {
    clearTimeout(timeout);
  }
}

function configureAutoUpdater() {
  if (
    updaterConfigured
  ) {
    return;
  }

  updaterConfigured =
    true;

  if (
    !app.isPackaged
  ) {
    setUpdateState({
      status:
        "disabled",

      message:
        "Atualizações automáticas ficam disponíveis na versão instalada.",
    });

    console.log(
      "[updater] Desabilitado em desenvolvimento."
    );

    return;
  }

  const updater =
    getAutoUpdater();

  /*
   * Fluxo manual:
   * - verifica automaticamente;
   * - avisa o React;
   * - o usuário escolhe quando baixar;
   * - o usuário escolhe quando instalar/reiniciar.
   */
  /*
   * Define a origem explicitamente em runtime. Isso evita que uma
   * configuração antiga do app-update.yml mantenha a instalação presa
   * a uma release anterior após atualizações manuais.
   */
  configureGitHubUpdateFeed();

  updater.autoDownload =
    false;

  updater.autoInstallOnAppQuit =
    false;

  updater.allowPrerelease =
    IS_PRERELEASE;

  updater.allowDowngrade =
    false;

  updater.channel =
    UPDATE_CHANNEL;

  updater.on(
    "checking-for-update",
    () => {
      console.log(
        "[updater] Verificando atualizações..."
      );

      setUpdateState({
        status:
          "checking",

        availableVersion:
          null,

        percent:
          0,

        transferred:
          0,

        total:
          0,

        bytesPerSecond:
          0,

        message:
          "Verificando atualizações...",
      });
    }
  );

  updater.on(
    "update-available",
    (
      info:
        UpdateInfo
    ) => {
      if (compareAppVersions(info.version, app.getVersion()) <= 0) {
        console.log(
          `[updater] Manifesto ignorado por não ser mais recente: ${info.version} <= ${app.getVersion()}`
        );
        setUpdateState({
          status: "not-available",
          availableVersion: null,
          percent: 0,
          transferred: 0,
          total: 0,
          bytesPerSecond: 0,
          message: "Você está usando a versão mais recente.",
        });
        return;
      }

      console.log(
        `[updater] Nova versão disponível: ${info.version}`
      );

      setUpdateState({
        status:
          "available",

        availableVersion:
          info.version,

        percent:
          0,

        transferred:
          0,

        total:
          0,

        bytesPerSecond:
          0,

        message:
          `Nova versão ${info.version} disponível.`,
      });
    }
  );

  updater.on(
    "update-not-available",
    (
      info:
        UpdateInfo
    ) => {
      console.log(
        `[updater] Aplicativo atualizado: ${info.version}`
      );

      setUpdateState({
        status:
          "not-available",

        availableVersion:
          null,

        percent:
          0,

        transferred:
          0,

        total:
          0,

        bytesPerSecond:
          0,

        message:
          "Você está usando a versão mais recente.",
      });
    }
  );

  updater.on(
    "download-progress",
    (
      progress:
        ProgressInfo
    ) => {
      const percent =
        Math.max(
          0,
          Math.min(
            100,
            Number(
              progress.percent
                .toFixed(
                  1
                )
            )
          )
        );

      setUpdateState({
        status:
          "downloading",

        percent,

        transferred:
          progress.transferred,

        total:
          progress.total,

        bytesPerSecond:
          progress.bytesPerSecond,

        message:
          `Baixando atualização... ${percent}%`,
      });
    }
  );

  updater.on(
    "update-downloaded",
    (
      info:
        UpdateInfo
    ) => {
      console.log(
        `[updater] Atualização ${info.version} pronta para instalar.`
      );

      setUpdateState({
        status:
          "downloaded",

        availableVersion:
          info.version,

        percent:
          100,

        message:
          "Atualização baixada. Pronta para instalar e reiniciar.",
      });
    }
  );

  updater.on(
    "error",
    (
      error:
        Error
    ) => {
      console.error(
        "[updater] Erro:",
        error
      );

      setUpdateState({
        status:
          "error",

        message:
          error.message ||
          "Não foi possível verificar ou baixar a atualização.",
      });
    }
  );

  console.log(
    `[updater] Configurado. Origem: ${UPDATE_REPOSITORY.owner}/${UPDATE_REPOSITORY.repo}; canal: ${UPDATE_CHANNEL}`
  );
}

async function checkForUpdates() {
  configureAutoUpdater();

  if (
    !app.isPackaged
  ) {
    return updateState;
  }

  if (
    updateState.status ===
      "checking" ||
    updateState.status ===
      "downloading"
  ) {
    return updateState;
  }

  try {
    setUpdateState({
      status: "checking",
      availableVersion: null,
      message: "Verificando atualizações...",
    });

    const discovery = await configureDiscoveredUpdateFeed();

    if (discovery === "current") {
      setUpdateState({
        status: "not-available",
        availableVersion: null,
        percent: 0,
        transferred: 0,
        total: 0,
        bytesPerSecond: 0,
        message: "Você está usando a versão mais recente.",
      });
      return updateState;
    }

    await getAutoUpdater()
      .checkForUpdates();

    return updateState;
  } catch (error) {
    console.error(
      "[updater] Falha na verificação:",
      error
    );

    setUpdateState({
      status:
        "error",

      message:
        error instanceof Error
          ? error.message
          : "Falha ao verificar atualizações.",
    });

    return updateState;
  }
}

async function downloadUpdate() {
  configureAutoUpdater();

  if (
    !app.isPackaged
  ) {
    return updateState;
  }

  if (
    updateState.status !==
      "available"
  ) {
    return updateState;
  }

  try {
    setUpdateState({
      status:
        "downloading",

      percent:
        0,

      message:
        "Iniciando download da atualização...",
    });

    await getAutoUpdater()
      .downloadUpdate();

    return updateState;
  } catch (error) {
    console.error(
      "[updater] Falha no download:",
      error
    );

    setUpdateState({
      status:
        "error",

      message:
        error instanceof Error
          ? error.message
          : "Falha ao baixar atualização.",
    });

    return updateState;
  }
}

function installDownloadedUpdate() {
  if (
    !app.isPackaged ||
    updateState.status !==
      "downloaded"
  ) {
    return false;
  }

  console.log(
    "[updater] Instalando atualização e reiniciando..."
  );

  isQuitting =
    true;

  stopBackend();

  getAutoUpdater()
    .quitAndInstall(
      false,
      true
    );

  return true;
}

function scheduleInitialUpdateCheck() {
  if (
    !app.isPackaged ||
    initialUpdateCheckScheduled
  ) {
    return;
  }

  initialUpdateCheckScheduled =
    true;

  setTimeout(
    () => {
      void checkForUpdates();
    },
    UPDATE_CHECK_DELAY
  );
}

/* =========================================================
   IPC
========================================================= */

function registerIpcHandlers() {
  ipcMain.removeHandler(
    "app:get-version"
  );

  ipcMain.removeHandler(
    "updater:get-state"
  );

  ipcMain.removeHandler(
    "updater:check"
  );

  ipcMain.removeHandler(
    "updater:download"
  );

  ipcMain.removeHandler(
    "updater:install"
  );

  ipcMain.removeHandler("configuration:get");
  ipcMain.removeHandler("configuration:import-env");
  ipcMain.removeHandler("configuration:diagnose-database");
  ipcMain.removeHandler("configuration:save");
  ipcMain.removeHandler("configuration:recover-key");
  ipcMain.removeHandler("startup:get");
  ipcMain.removeHandler("startup:set");
  ipcMain.removeHandler("notifications:show");

  ipcMain.handle("startup:get", () => ({ enabled: process.platform === "win32" && app.getLoginItemSettings().openAtLogin }));
  ipcMain.handle("startup:set", (_event, enabled: unknown) => {
    if (process.platform !== "win32") return { enabled: false };
    const openAtLogin = Boolean(enabled);
    app.setLoginItemSettings({ openAtLogin, path: process.execPath });
    return { enabled: app.getLoginItemSettings().openAtLogin };
  });

  ipcMain.on("notifications:chat-unread", (event, count: unknown) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) return;
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) return;
    tray?.setToolTip(count ? `${APP_NAME} — ${count} ${count === 1 ? "mensagem não lida" : "mensagens não lidas"} no chat` : APP_NAME);
  });

  ipcMain.handle("notifications:show", (event, input: unknown) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !Notification.isSupported()) return false;
    if (!input || typeof input !== "object") return false;
    const payload = input as { key?: unknown; title?: unknown; body?: unknown; silent?: unknown };
    const key = typeof payload.key === "string" ? payload.key.slice(0, 500) : "";
    const title = typeof payload.title === "string" ? payload.title.trim().slice(0, 180) : "";
    const body = typeof payload.body === "string" ? payload.body.trim().slice(0, 800) : "";
    if (!key || !title || !body || desktopNotificationTimers.has(key)) return false;

    const notification = new Notification({
      title,
      body,
      silent: Boolean(payload.silent),
      icon: path.join(app.getAppPath(), "assets", "hub-icon.png"),
    });
    const closeTimer = setTimeout(() => notification.close(), 8_000);
    desktopNotificationTimers.set(key, closeTimer);
    notification.once("close", () => {
      clearTimeout(closeTimer);
      desktopNotificationTimers.delete(key);
    });
    notification.once("click", () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      // Forward only scoped keys. The renderer checks the signed-in user and resolves the target.
      if ((/^chat-message:\d+:\d+:\d+$/.test(key) || /^impl:\d+:(ticket|task|resumo):\d+:[\w.:-]+$/.test(key)) && mainWindow.webContents === event.sender) {
        mainWindow.webContents.send("notifications:open-chat", key);
      }
    });
    notification.show();
    return true;
  });

  ipcMain.handle(
    "app:get-version",
    () => {
      return app.getVersion();
    }
  );

  ipcMain.handle(
    "updater:get-state",
    () => {
      return updateState;
    }
  );

  ipcMain.handle(
    "updater:check",
    async () => {
      return checkForUpdates();
    }
  );

  ipcMain.handle(
    "updater:download",
    async () => {
      return downloadUpdate();
    }
  );

  ipcMain.handle(
    "updater:install",
    () => {
      return installDownloadedUpdate();
    }
  );

  ipcMain.handle("configuration:get", () => {
    const azure = resolveAzureConfiguration();
    const email = resolveEmailConfiguration();
    const microsoft = resolveMicrosoftConfiguration();

    return {
      databaseConfigured: Boolean(readSecureValue("databaseUrl") || process.env.DATABASE_URL),
      organization: azure.organization,
      project: azure.project,
      wiki: azure.wiki,
      patConfigured: Boolean(azure.pat),
      tenantId: microsoft.tenantId,
      clientId: microsoft.clientId,
      sharePointSiteUrl: microsoft.sharePointSiteUrl,
      bpmnSiteUrl: microsoft.bpmnSiteUrl,
      microsoftConfigured: Boolean(microsoft.tenantId && microsoft.clientId),
      smtpHost: email.host,
      smtpPort: email.port,
      smtpSecure: email.secure === "true",
      smtpUser: email.user,
      smtpFrom: email.from,
      smtpPasswordConfigured: Boolean(email.password),
      emailConfigured: Boolean(
        email.host &&
        email.port &&
        email.user &&
        email.password &&
        email.from
      ),
    };
  });

  ipcMain.handle("configuration:import-env", async () => {
    return selectConfigurationFile();
  });

  // Diagnóstico de rede sem transmitir a senha ou abrir conexão ao banco.
  // A autenticação real é verificada pelo readiness do backend após reiniciar.
  ipcMain.handle("configuration:diagnose-database", async (_event, candidate: unknown) => {
    const raw = typeof candidate === "string" && candidate.trim()
      ? candidate.trim() : (readSecureValue("databaseUrl") || "");
    let parsed: URL;
    try {
      parsed = new URL(raw);
      if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname)
        throw new Error("URL inválida");
    } catch {
      return { ok: false, message: "DATABASE_URL inválida ou ausente." };
    }
    const host = parsed.hostname;
    const port = Number(parsed.port || "5432");
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      return { ok: false, message: "Porta PostgreSQL inválida." };
    return await new Promise<{ ok: boolean; message: string }>((resolve) => {
      const socket = net.createConnection({ host, port });
      const finish = (ok: boolean, message: string) => {
        socket.destroy();
        resolve({ ok, message });
      };
      socket.setTimeout(4500);
      socket.once("connect", () => finish(true, "Servidor PostgreSQL acessível pela rede. A autenticação será validada ao reiniciar."));
      socket.once("timeout", () => finish(false, "Tempo limite de conexão. Verifique rede, VPN e firewall."));
      socket.once("error", () => finish(false, "Não foi possível alcançar o PostgreSQL. Verifique endereço, porta e VPN."));
    });
  });

  ipcMain.handle("configuration:recover-key", async (event, input: unknown) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      throw new Error("A recuperação deve ser iniciada pela janela principal.");
    }
    const recovery = input && typeof input === "object"
      ? input as { candidate?: unknown; legacyRekey?: unknown }
      : { candidate: input, legacyRekey: false };
    const candidate = typeof recovery.candidate === "string" ? recovery.candidate.trim() : "";
    const legacyRekey = recovery.legacyRekey === true;
    if (candidate.length < 32 || candidate.length > 4096) {
      throw new Error("Chave de recuperação inválida.");
    }
    const decision = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "Recuperação de credenciais",
      message: "Confirmar recuperação da chave de integração?",
      detail: legacyRekey
        ? "Os registros estão legíveis apenas com a chave legada desta instalação, então o valor informado não pôde ser confirmado pelo banco. Ao continuar, o Hub usará esse valor como SYSTEM_CONFIG_KEY e recriptografará os registros recuperáveis. Confirme que esta é a chave compartilhada correta para todas as instalações. A JWT_SECRET de autenticação não será alterada."
        : "A chave foi confirmada contra os registros existentes. Ela será armazenada com proteção do Windows e o TechLead Hub será reiniciado. A JWT_SECRET de autenticação não será alterada.",
      buttons: ["Cancelar", "Confirmar recuperação"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (decision.response !== 1) return { saved: false };
    saveSecureValue("systemConfigKey", candidate);
    // Sem retornar segredos ao renderer; reiniciar apenas após persistência.
    setTimeout(() => {
      isQuitting = true;
      stopBackend();
      app.relaunch();
      app.exit(0);
    }, 600);
    return { saved: true };
  });

  ipcMain.handle("configuration:save", async (_event, input: unknown) => {
    const result = saveApplicationConfiguration(input);

    if (mainWindow) {
      setTimeout(() => {
        isQuitting = true;
        stopBackend();
        app.relaunch();
        app.exit(0);
      }, 500);
    }

    return result;
  });
}

/* =========================================================
   CAMINHOS
========================================================= */

function getBackendRoot() {
  if (app.isPackaged) {
    return path.join(
      process.resourcesPath,
      "backend"
    );
  }

  return path.resolve(
    __dirname,
    "../../backend"
  );
}

function getBackendEntry() {
  return path.join(
    getBackendRoot(),
    "dist",
    "server.js"
  );
}

function getUserConfigDirectory() {
  return app.getPath(
    "userData"
  );
}

function getUserConfigPath() {
  return path.join(
    getUserConfigDirectory(),
    CONFIG_FILENAME
  );
}

function getSecureConfigPath() {
  return path.join(
    getUserConfigDirectory(),
    SECURE_CONFIG_FILENAME
  );
}

function getDevelopmentEnvPath() {
  return path.join(
    getBackendRoot(),
    ".env"
  );
}

function getStartupLogPath() {
  return path.join(getUserConfigDirectory(), STARTUP_LOG_FILENAME);
}

function redactStartupLog(value: string) {
  return value
    .replace(/("(?:DATABASE_URL|SYSTEM_CONFIG_KEY|JWT_SECRET|AZURE_DEVOPS_PAT|MOVIDESK_TOKEN|SMTP_PASSWORD|token|secret|password|authorization)"\s*:\s*")[^"]*(")/gi, "$1[REDACTED]$2")
    .replace(/((?:DATABASE_URL|SYSTEM_CONFIG_KEY|JWT_SECRET|AZURE_DEVOPS_PAT|MOVIDESK_TOKEN|SMTP_PASSWORD)\s*[=:]\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/[^:/\s]+:)[^@/\s]+@/gi, "$1[REDACTED]@")
    .replace(/([?&](?:token|pat|secret|password|key)=)[^&#\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+/gi, "$1[REDACTED]");
}

function writeStartupLog(source: string, value: unknown) {
  const content = redactStartupLog(String(value ?? "")).slice(0, 32_000);
  if (!content.trim()) return;
  const timestamp = new Date().toISOString();
  const entries = content.split(/\r?\n/).filter(Boolean).map((line) => `${timestamp} [${source}] ${line}`);
  startupLogTail.push(...entries);
  if (startupLogTail.length > STARTUP_LOG_TAIL_LINES) {
    startupLogTail.splice(0, startupLogTail.length - STARTUP_LOG_TAIL_LINES);
  }

  try {
    const logPath = getStartupLogPath();
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    if (fs.existsSync(logPath) && fs.statSync(logPath).size > STARTUP_LOG_MAX_BYTES) {
      const previousPath = `${logPath}.previous`;
      try { fs.rmSync(previousPath, { force: true }); } catch { /* manter o log atual */ }
      fs.renameSync(logPath, previousPath);
    }
    fs.appendFileSync(logPath, `${entries.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
  } catch (error) {
    console.warn("[desktop] Não foi possível gravar o log de inicialização.", error instanceof Error ? error.name : "erro desconhecido");
  }
}

function startupFailureDetails(reason: string) {
  const tail = startupLogTail.slice(-35).join("\n").slice(-5_000);
  return `${reason}\n\nLog completo: ${getStartupLogPath()}${tail ? `\n\nÚltimos eventos:\n${tail}` : ""}`;
}

async function openStartupLog() {
  try {
    const result = await shell.openPath(getStartupLogPath());
    if (result) console.warn("[desktop] Não foi possível abrir o log:", result);
  } catch (error) {
    console.warn("[desktop] Não foi possível abrir o log.", error instanceof Error ? error.name : "erro desconhecido");
  }
}

/* =========================================================
   CONFIGURAÇÃO SEGURA
========================================================= */

type SecureConfig = {
  version: 1;

  databaseUrl?: string;

  jwtSecret?: string;
  systemConfigKey?: string;

  azureOrganization?: string;
  azureProject?: string;
  azureWiki?: string;
  azurePat?: string;

  microsoftTenantId?: string;
  microsoftClientId?: string;
  sharePointSiteUrl?: string;
  bpmnSiteUrl?: string;

  smtpHost?: string;
  smtpPort?: string;
  smtpSecure?: string;
  smtpUser?: string;
  smtpPassword?: string;
  smtpFrom?: string;
};

type SecureConfigKey =
  | "databaseUrl"
  | "jwtSecret"
  | "systemConfigKey"
  | "azureOrganization"
  | "azureProject"
  | "azureWiki"
  | "azurePat"
  | "microsoftTenantId"
  | "microsoftClientId"
  | "sharePointSiteUrl"
  | "bpmnSiteUrl"
  | "smtpHost"
  | "smtpPort"
  | "smtpSecure"
  | "smtpUser"
  | "smtpPassword"
  | "smtpFrom";

function parseEnvValue(content: string, key: string) {
  return parseEnvironmentValue(content, key);
}

function readEnvValueFromFile(
  filePath: string,
  key: string
) {
  try {
    if (
      !fs.existsSync(
        filePath
      )
    ) {
      return null;
    }

    const content =
      fs.readFileSync(
        filePath,
        "utf8"
      );

    return (
      parseEnvValue(
        content,
        key
      ) ||
      null
    );
  } catch (error) {
    console.error(
      `[desktop] Não foi possível ler ${key} da configuração:`,
      error
    );

    return null;
  }
}

function removeEnvValueFromFile(
  filePath: string,
  key: string
) {
  try {
    if (
      !fs.existsSync(
        filePath
      )
    ) {
      return;
    }

    const content =
      fs.readFileSync(
        filePath,
        "utf8"
      );

    const lines =
      content.split(
        /\r?\n/
      );

    const filtered =
      lines.filter(
        (
          originalLine
        ) => {
          const trimmed =
            originalLine.trim();

          if (
            !trimmed ||
            trimmed.startsWith("#")
          ) {
            return true;
          }

          const normalized =
            trimmed.startsWith(
              "export "
            )
              ? trimmed.slice(
                  "export ".length
                )
              : trimmed;

          const separatorIndex =
            normalized.indexOf(
              "="
            );

          if (
            separatorIndex < 1
          ) {
            return true;
          }

          const currentKey =
            normalized
              .slice(
                0,
                separatorIndex
              )
              .trim();

          return (
            currentKey !==
            key
          );
        }
      );

    const meaningfulLines =
      filtered.filter(
        (line) =>
          line.trim()
      );

    if (
      meaningfulLines.length ===
      0
    ) {
      fs.rmSync(
        filePath,
        {
          force: true,
        }
      );

      return;
    }

    fs.writeFileSync(
      filePath,
      `${filtered
        .join("\n")
        .replace(
          /\n+$/,
          ""
        )}\n`,
      {
        encoding:
          "utf8",

        mode:
          0o600,
      }
    );
  } catch (error) {
    /*
     * A remoção do legado é uma etapa de limpeza.
     * Se falhar, não interrompemos a inicialização.
     */
    console.warn(
      `[desktop] Não foi possível remover ${key} da configuração legada:`,
      error
    );
  }
}

function ensureSecureStorageAvailable() {
  if (
    safeStorage
      .isEncryptionAvailable()
  ) {
    return;
  }

  throw new Error(
    "A proteção segura de credenciais do Windows não está disponível nesta sessão."
  );
}

function readSecureConfig():
  SecureConfig {
  const secureConfigPath =
    getSecureConfigPath();

  if (
    !fs.existsSync(
      secureConfigPath
    )
  ) {
    return {
      version:
        1,
    };
  }

  try {
    const content =
      fs.readFileSync(
        secureConfigPath,
        "utf8"
      );

    const parsed =
      JSON.parse(
        content
      ) as
        Partial<SecureConfig>;

    if (!parsed || typeof parsed !== "object" || (parsed.version !== undefined && parsed.version !== 1)) {
      throw new Error("Versão de configuração local não reconhecida.");
    }
    for (const [key, value] of Object.entries(parsed)) {
      if (key !== "version" && value !== undefined && typeof value !== "string") {
        throw new Error("Formato de configuração local inválido.");
      }
    }

    return {
      version:
        1,

      databaseUrl:
        typeof parsed.databaseUrl ===
        "string"
          ? parsed.databaseUrl
          : undefined,

      jwtSecret:
        typeof parsed.jwtSecret ===
        "string"
          ? parsed.jwtSecret
          : undefined,
      systemConfigKey:
        typeof parsed.systemConfigKey === "string"
          ? parsed.systemConfigKey
          : undefined,

      azureOrganization:
        typeof parsed.azureOrganization === "string"
          ? parsed.azureOrganization
          : undefined,
      azureProject:
        typeof parsed.azureProject === "string"
          ? parsed.azureProject
          : undefined,
      azureWiki:
        typeof parsed.azureWiki === "string"
          ? parsed.azureWiki
          : undefined,
      azurePat:
        typeof parsed.azurePat === "string"
          ? parsed.azurePat
          : undefined,

      microsoftTenantId: typeof parsed.microsoftTenantId === "string" ? parsed.microsoftTenantId : undefined,
      microsoftClientId: typeof parsed.microsoftClientId === "string" ? parsed.microsoftClientId : undefined,
      sharePointSiteUrl: typeof parsed.sharePointSiteUrl === "string" ? parsed.sharePointSiteUrl : undefined,
      bpmnSiteUrl: typeof parsed.bpmnSiteUrl === "string" ? parsed.bpmnSiteUrl : undefined,

      smtpHost:
        typeof parsed.smtpHost === "string"
          ? parsed.smtpHost
          : undefined,
      smtpPort:
        typeof parsed.smtpPort === "string"
          ? parsed.smtpPort
          : undefined,
      smtpSecure:
        typeof parsed.smtpSecure === "string"
          ? parsed.smtpSecure
          : undefined,
      smtpUser:
        typeof parsed.smtpUser === "string"
          ? parsed.smtpUser
          : undefined,
      smtpPassword:
        typeof parsed.smtpPassword === "string"
          ? parsed.smtpPassword
          : undefined,
      smtpFrom:
        typeof parsed.smtpFrom === "string"
          ? parsed.smtpFrom
          : undefined,
    };
  } catch (error) {
    console.error("[desktop] O arquivo de configuração segura está inválido; dados existentes foram preservados.", error instanceof Error ? error.name : "erro desconhecido");
    throw new Error("O arquivo de configurações locais está inválido. Ele foi preservado para recuperação e não será sobrescrito automaticamente.");
  }
}

function writeSecureConfig(
  config:
    SecureConfig
) {
  ensureSecureStorageAvailable();

  const secureConfigPath =
    getSecureConfigPath();

  fs.mkdirSync(
    path.dirname(
      secureConfigPath
    ),
    {
      recursive:
        true,
    }
  );

  const temporaryPath = `${secureConfigPath}.${process.pid}.${crypto.randomBytes(8).toString("hex")}.tmp`;
  let descriptor: number | undefined;
  try {
    descriptor = fs.openSync(temporaryPath, "wx", 0o600);
    fs.writeFileSync(descriptor, `${JSON.stringify(config, null, 2)}\n`, "utf8");
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    fs.renameSync(temporaryPath, secureConfigPath);
  } catch (error) {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    try { fs.rmSync(temporaryPath, { force: true }); } catch { /* preserva o arquivo anterior */ }
    throw error;
  }
}

function encryptSecret(
  value: string
) {
  ensureSecureStorageAvailable();

  return safeStorage
    .encryptString(
      value
    )
    .toString(
      "base64"
    );
}

function decryptSecret(
  encryptedValue: string
) {
  ensureSecureStorageAvailable();

  return safeStorage
    .decryptString(
      Buffer.from(
        encryptedValue,
        "base64"
      )
    );
}

function readSecureValue(
  key:
    SecureConfigKey
) {
  const config =
    readSecureConfig();

  const encryptedValue =
    config[key];

  if (
    !encryptedValue
  ) {
    return null;
  }

  try {
    return decryptSecret(
      encryptedValue
    );
  } catch (error) {
    console.error(`[desktop] Não foi possível descriptografar a configuração local '${key}'.`, error instanceof Error ? error.name : "erro desconhecido");
    throw new Error(`Não foi possível recuperar '${key}' do armazenamento protegido do Windows. O arquivo foi preservado; não salve novas configurações até recuperar o acesso.`);
  }
}

function saveSecureValue(
  key:
    SecureConfigKey,
  value: string
) {
  const config =
    readSecureConfig();

  config[key] =
    encryptSecret(
      value
    );

  writeSecureConfig(
    config
  );
}

function migrateLegacyEnvValue(
  envKey: string,
  secureKey:
    SecureConfigKey
) {
  const legacyConfigPath =
    getUserConfigPath();

  const legacyValue =
    readEnvValueFromFile(
      legacyConfigPath,
      envKey
    );

  if (
    !legacyValue
  ) {
    return null;
  }

  saveSecureValue(
    secureKey,
    legacyValue
  );

  /*
   * Só removemos o valor em texto puro depois que a cópia
   * criptografada foi persistida com sucesso.
   */
  removeEnvValueFromFile(
    legacyConfigPath,
    envKey
  );

  console.log(
    `[desktop] ${envKey} migrada para o armazenamento seguro.`
  );

  return legacyValue;
}

function resolveSystemConfigKey() {
  const provided = process.env.SYSTEM_CONFIG_KEY?.trim();
  const secure = readSecureValue("systemConfigKey");
  const selected = selectSystemConfigKey({ packaged: app.isPackaged, environmentValue: provided, secureValue: secure });
  if (selected) return selected;

  // Instalações antigas podem conter configuração legada. Nunca gerar
  // chave aleatória sobre dados existentes em SystemSetting.
  const migrated = migrateLegacyEnvValue("SYSTEM_CONFIG_KEY", "systemConfigKey");
  if (migrated) return migrated;

  if (!app.isPackaged) {
    return readEnvValueFromFile(getDevelopmentEnvPath(), "SYSTEM_CONFIG_KEY") || "";
  }
  return "";
}

function resolveJwtSecret() {
  /*
   * 1. Ambiente explícito.
   *
   * Útil para desenvolvimento e automação. Não persistimos
   * automaticamente valores recebidos pelo processo.
   */
  const fromEnvironment =
    process.env.JWT_SECRET
      ?.trim();

  if (
    fromEnvironment
  ) {
    console.log(
      "[desktop] JWT_SECRET recebida pelo ambiente."
    );

    return fromEnvironment;
  }

  /*
   * 2. Armazenamento seguro.
   */
  const secureSecret =
    readSecureValue(
      "jwtSecret"
    );

  if (
    secureSecret
  ) {
    console.log(
      "[desktop] JWT_SECRET segura carregada."
    );

    return secureSecret;
  }

  /*
   * 3. Migração automática de versões anteriores.
   */
  const migratedSecret =
    migrateLegacyEnvValue(
      "JWT_SECRET",
      "jwtSecret"
    );

  if (
    migratedSecret
  ) {
    return migratedSecret;
  }

  /*
   * 4. Desenvolvimento.
   */
  if (
    !app.isPackaged
  ) {
    const developmentSecret =
      readEnvValueFromFile(
        getDevelopmentEnvPath(),
        "JWT_SECRET"
      );

    if (
      developmentSecret
    ) {
      console.log(
        "[desktop] JWT_SECRET de desenvolvimento carregada."
      );

      return developmentSecret;
    }
  }

  /*
   * 5. Nova instalação.
   *
   * Cada instalação mantém um segredo local próprio.
   * Os JWTs emitidos por essa máquina são validados pelo
   * backend local dessa mesma instalação.
   */
  const generated =
    crypto
      .randomBytes(
        48
      )
      .toString(
        "base64url"
      );

  saveSecureValue(
    "jwtSecret",
    generated
  );

  console.log(
    "[desktop] JWT_SECRET local gerada e protegida pelo sistema operacional."
  );

  return generated;
}

function readDatabaseUrlFromFile(
  filePath: string
) {
  try {
    if (
      !fs.existsSync(
        filePath
      )
    ) {
      return null;
    }

    const content =
      fs.readFileSync(
        filePath,
        "utf8"
      );

    const value =
      parseEnvValue(
        content,
        "DATABASE_URL"
      );

    return (
      value ||
      null
    );
  } catch (error) {
    console.error(
      "[desktop] Não foi possível ler a configuração de banco:",
      error
    );

    return null;
  }
}

function saveDatabaseUrl(
  databaseUrl: string
) {
  saveSecureValue(
    "databaseUrl",
    databaseUrl
  );

  console.log(
    "[desktop] Conexão com o banco armazenada de forma protegida."
  );
}

type AzureConfiguration = {
  organization: string;
  project: string;
  wiki: string;
  pat: string;
};

function resolveAzureConfiguration(): AzureConfiguration {
  const read = (
    envName: string,
    secureKey: SecureConfigKey,
  ) =>
    process.env[envName]?.trim() ||
    readSecureValue(secureKey) ||
    migrateLegacyEnvValue(envName, secureKey) ||
    (!app.isPackaged
      ? readEnvValueFromFile(getDevelopmentEnvPath(), envName)
      : null) ||
    "";

  return {
    organization: read("AZURE_DEVOPS_ORGANIZATION", "azureOrganization"),
    project: read("AZURE_DEVOPS_PROJECT", "azureProject"),
    wiki: read("AZURE_DEVOPS_WIKI", "azureWiki"),
    pat: read("AZURE_DEVOPS_PAT", "azurePat"),
  };
}

type EmailConfiguration = {
  host: string;
  port: string;
  secure: string;
  user: string;
  password: string;
  from: string;
};

function resolveEmailConfiguration(): EmailConfiguration {
  const read = (
    envName: string,
    secureKey: SecureConfigKey,
  ) =>
    process.env[envName]?.trim() ||
    readSecureValue(secureKey) ||
    migrateLegacyEnvValue(envName, secureKey) ||
    (!app.isPackaged
      ? readEnvValueFromFile(getDevelopmentEnvPath(), envName)
      : null) ||
    "";

  return {
    host: read("SMTP_HOST", "smtpHost"),
    port: read("SMTP_PORT", "smtpPort") || "587",
    secure: read("SMTP_SECURE", "smtpSecure") || "false",
    user: read("SMTP_USER", "smtpUser"),
    password: read("SMTP_PASSWORD", "smtpPassword"),
    from: read("SMTP_FROM", "smtpFrom"),
  };
}

type MicrosoftConfiguration = {
  tenantId: string;
  clientId: string;
  sharePointSiteUrl: string;
  bpmnSiteUrl: string;
};

function resolveMicrosoftConfiguration(): MicrosoftConfiguration {
  const read = (envName: string, secureKey: SecureConfigKey) =>
    process.env[envName]?.trim() || readSecureValue(secureKey) ||
    migrateLegacyEnvValue(envName, secureKey) ||
    (!app.isPackaged ? readEnvValueFromFile(getDevelopmentEnvPath(), envName) : null) || "";

  return {
    tenantId: read("MICROSOFT_TENANT_ID", "microsoftTenantId"),
    clientId: read("MICROSOFT_CLIENT_ID", "microsoftClientId"),
    sharePointSiteUrl: read("SHAREPOINT_SITE_URL", "sharePointSiteUrl") ||
      "https://siagri365.sharepoint.com/sites/cooperativas-agroindustrias-simer",
    bpmnSiteUrl: read("SHAREPOINT_BPMN_SITE_URL", "bpmnSiteUrl") ||
      "https://siagri365.sharepoint.com/sites/FluxoBPMNSimer",
  };
}

type ConfigurationInput = {
  databaseUrl?: unknown;
  systemConfigKey?: unknown;
  organization?: unknown;
  project?: unknown;
  wiki?: unknown;
  pat?: unknown;
  smtpHost?: unknown;
  smtpPort?: unknown;
  smtpSecure?: unknown;
  smtpUser?: unknown;
  smtpPassword?: unknown;
  smtpFrom?: unknown;
  tenantId?: unknown;
  clientId?: unknown;
  sharePointSiteUrl?: unknown;
  bpmnSiteUrl?: unknown;
};

type ConfigurationValues = {
  databaseUrl: string;
  systemConfigKey: string;
  organization: string;
  project: string;
  wiki: string;
  pat: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: string;
  smtpUser: string;
  smtpPassword: string;
  smtpFrom: string;
  tenantId: string;
  clientId: string;
  sharePointSiteUrl: string;
  bpmnSiteUrl: string;
};

function normalizeConfigurationInput(input: unknown): ConfigurationValues {
  if (!input || typeof input !== "object") {
    throw new Error("Configuração inválida.");
  }

  const value = input as ConfigurationInput;
  const text = (candidate: unknown) =>
    typeof candidate === "string" ? candidate.trim() : "";

  return {
    databaseUrl: text(value.databaseUrl),
    systemConfigKey: text(value.systemConfigKey),
    organization: text(value.organization),
    project: text(value.project),
    wiki: text(value.wiki),
    pat: text(value.pat),
    smtpHost: text(value.smtpHost),
    smtpPort: text(value.smtpPort),
    smtpSecure: text(value.smtpSecure) || "false",
    smtpUser: text(value.smtpUser),
    smtpPassword: text(value.smtpPassword),
    smtpFrom: text(value.smtpFrom),
    tenantId: text(value.tenantId),
    clientId: text(value.clientId),
    sharePointSiteUrl: text(value.sharePointSiteUrl),
    bpmnSiteUrl: text(value.bpmnSiteUrl),
  };
}

function saveApplicationConfiguration(input: unknown) {
  const value = normalizeConfigurationInput(input);
  if (value.systemConfigKey && value.systemConfigKey.length < 32) {
    throw new Error("A SYSTEM_CONFIG_KEY deve ter pelo menos 32 caracteres.");
  }

  const databaseUrl =
    value.databaseUrl ||
    readSecureValue("databaseUrl") ||
    process.env.DATABASE_URL?.trim() ||
    "";

  const existingAzure = resolveAzureConfiguration();
  const organization =
    value.organization ||
    existingAzure.organization;
  const project =
    value.project ||
    existingAzure.project;
  const wiki =
    value.wiki ||
    existingAzure.wiki;
  const pat =
    value.pat ||
    existingAzure.pat;

  const existingEmail = resolveEmailConfiguration();
  const existingMicrosoft = resolveMicrosoftConfiguration();
  const smtpHost = value.smtpHost || existingEmail.host;
  const smtpPortValue = value.smtpPort || (existingEmail.host ? existingEmail.port : "");
  const smtpSecure = value.smtpSecure || existingEmail.secure;
  const smtpUser = value.smtpUser || existingEmail.user;
  const smtpPassword = value.smtpPassword || existingEmail.password;
  const smtpFrom = value.smtpFrom || existingEmail.from;

  if (
    !databaseUrl ||
    !/^postgres(?:ql)?:\/\//i.test(databaseUrl)
  ) {
    throw new Error("Informe uma DATABASE_URL PostgreSQL válida.");
  }

  const azureFields = [organization, project, wiki, pat];
  const hasSomeAzure = azureFields.some(Boolean);
  const hasAllAzure = azureFields.every(Boolean);

  if (hasSomeAzure && !hasAllAzure) {
    throw new Error("Preencha Organização, Projeto, Wiki e PAT, ou deixe todos os campos do Azure vazios.");
  }

  const emailFields = [
    smtpHost,
    smtpPortValue,
    smtpUser,
    smtpPassword,
    smtpFrom,
  ];
  const hasSomeEmail = emailFields.some(Boolean);
  const hasAllEmail = emailFields.every(Boolean);
  const smtpPort = Number(smtpPortValue);

  if (
    hasSomeEmail &&
    (
      !hasAllEmail ||
      !Number.isInteger(smtpPort) ||
      smtpPort < 1 ||
      smtpPort > 65535
    )
  ) {
    throw new Error("Preencha servidor, porta, usuário, senha e remetente do e-mail com valores válidos.");
  }

  saveSecureValue("databaseUrl", databaseUrl);
  if (value.systemConfigKey) saveSecureValue("systemConfigKey", value.systemConfigKey);

  if (hasAllAzure) {
    saveSecureValue("azureOrganization", organization);
    saveSecureValue("azureProject", project);
    saveSecureValue("azureWiki", wiki);
    saveSecureValue("azurePat", pat);
  }

  if (hasAllEmail) {
    saveSecureValue("smtpHost", smtpHost);
    saveSecureValue("smtpPort", smtpPortValue);
    saveSecureValue("smtpSecure", smtpSecure || "false");
    saveSecureValue("smtpUser", smtpUser);
    saveSecureValue("smtpPassword", smtpPassword);
    saveSecureValue("smtpFrom", smtpFrom);
  }

  const tenantId = value.tenantId || existingMicrosoft.tenantId;
  const clientId = value.clientId || existingMicrosoft.clientId;
  if (Boolean(tenantId) !== Boolean(clientId)) {
    throw new Error("Informe Tenant ID e Client ID juntos para ativar o Microsoft 365.");
  }
  if (tenantId && !/^[0-9a-f-]{36}$/i.test(tenantId)) {
    throw new Error("O Tenant ID informado não é um GUID válido.");
  }
  if (clientId && !/^[0-9a-f-]{36}$/i.test(clientId)) {
    throw new Error("O Client ID informado não é um GUID válido.");
  }
  if (tenantId && clientId) {
    saveSecureValue("microsoftTenantId", tenantId);
    saveSecureValue("microsoftClientId", clientId);
    saveSecureValue("sharePointSiteUrl", value.sharePointSiteUrl || existingMicrosoft.sharePointSiteUrl);
    saveSecureValue("bpmnSiteUrl", value.bpmnSiteUrl || existingMicrosoft.bpmnSiteUrl);
  }

  return { success: true, restartRequired: Boolean(mainWindow) };
}

async function selectConfigurationFile() {
  const selection = await dialog.showOpenDialog({
    title: "Importar configuração do TechLead Hub",
    properties: ["openFile"],
    filters: [
      { name: "Arquivo de ambiente", extensions: ["env"] },
      { name: "Todos os arquivos", extensions: ["*"] },
    ],
  });

  const selectedFile = selection.filePaths[0];

  if (selection.canceled || !selectedFile) {
    return null;
  }

  const size = fs.statSync(selectedFile).size;
  if (size > 128 * 1024) throw new Error("Arquivo .env muito grande (máximo de 128 KB).");
  const content = fs.readFileSync(selectedFile, "utf8");

  return {
    databaseUrl: parseEnvValue(content, "DATABASE_URL") || "",
    systemConfigKey: parseEnvValue(content, "SYSTEM_CONFIG_KEY") || "",
    organization: parseEnvValue(content, "AZURE_DEVOPS_ORGANIZATION") || "",
    project: parseEnvValue(content, "AZURE_DEVOPS_PROJECT") || "",
    wiki: parseEnvValue(content, "AZURE_DEVOPS_WIKI") || "",
    pat: parseEnvValue(content, "AZURE_DEVOPS_PAT") || "",
    movideskToken: parseEnvValue(content, "MOVIDESK_TOKEN") || "",
    movideskUrl: parseEnvValue(content, "MOVIDESK_URL") || "",
    smtpHost: parseEnvValue(content, "SMTP_HOST") || "",
    smtpPort: parseEnvValue(content, "SMTP_PORT") || "",
    smtpSecure: parseEnvValue(content, "SMTP_SECURE") || "",
    smtpUser: parseEnvValue(content, "SMTP_USER") || "",
    smtpPassword: parseEnvValue(content, "SMTP_PASSWORD") || "",
    smtpFrom: parseEnvValue(content, "SMTP_FROM") || "",
    tenantId: parseEnvValue(content, "MICROSOFT_TENANT_ID") || "",
    clientId: parseEnvValue(content, "MICROSOFT_CLIENT_ID") || "",
    sharePointSiteUrl: parseEnvValue(content, "SHAREPOINT_SITE_URL") || "",
    bpmnSiteUrl: parseEnvValue(content, "SHAREPOINT_BPMN_SITE_URL") || "",
  };
}

async function showIntegratedSetup(): Promise<string | null> {
  closeStartupWindow();
  return new Promise((resolve) => {
    setupWindow = new BrowserWindow({
      icon: path.join(app.getAppPath(), "assets", "hub-icon.png"),
      width: 760,
      height: 720,
      minWidth: 680,
      minHeight: 620,
      show: false,
      autoHideMenuBar: true,
      title: `${APP_NAME} - Configuração inicial`,
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Configuração inicial</title><style>
      *{box-sizing:border-box}body{margin:0;font-family:Segoe UI,Arial,sans-serif;background:#f4f6f8;color:#101828}.page{max-width:720px;margin:auto;padding:32px}.card{background:white;border:1px solid #e4e7ec;border-radius:18px;padding:28px;box-shadow:0 8px 28px rgba(16,24,40,.08)}h1{margin:0 0 6px;font-size:25px}.lead{color:#667085;margin:0 0 24px}.section{border-top:1px solid #eaecf0;padding-top:20px;margin-top:20px}label{display:block;font-size:13px;font-weight:700;margin:12px 0 6px}input{width:100%;padding:11px 12px;border:1px solid #d0d5dd;border-radius:9px;font-size:14px}small{color:#667085}.actions{display:flex;gap:10px;margin-top:24px}.button{border:0;border-radius:9px;padding:11px 16px;font-weight:700;cursor:pointer}.primary{background:#18c77a;color:#071a12}.secondary{background:#fff;border:1px solid #18c77a;color:#087443}.error{display:none;margin-top:16px;padding:11px;border-radius:8px;background:#fef3f2;color:#b42318}.optional{font-weight:400;color:#667085}
    </style></head><body><main class="page"><section class="card"><h1>Central de Recuperação</h1><p class="lead">Instalação inicial ou falha após atualização: verifique a conexão e restaure as configurações sem reinstalar. Credenciais são protegidas pelo Windows.</p><button class="button secondary" id="import">Selecionar arquivo .env</button><div class="section"><h3>Diagnóstico do PostgreSQL</h3><label>DATABASE_URL</label><input id="databaseUrl" type="password" autocomplete="off" placeholder="postgresql://usuario:senha@servidor:5432/banco"><small>O diagnóstico verifica rede e porta. O acesso ao banco será validado após reiniciar.</small><div class="actions"><button class="button secondary" id="diagnose">Testar conectividade</button></div><p id="diagnostic" role="status"></p><label>Chave compartilhada das integrações <span class="optional">(se o banco já possui credenciais)</span></label><input id="systemConfigKey" type="password" autocomplete="off" placeholder="SYSTEM_CONFIG_KEY"><small>Use a mesma chave original das outras instalações. Não gere uma nova; ela permite ler as credenciais Azure e Movidesk já salvas.</small></div><p class="lead">As credenciais Azure e Movidesk são recuperadas do banco após a conexão. A SYSTEM_CONFIG_KEY informada aqui é protegida pelo Windows.</p><div id="error" class="error" role="alert"></div><div class="actions"><button class="button primary" id="save">Validar e reiniciar</button></div></section></main><script>
      const error=document.getElementById('error');const diagnostic=document.getElementById('diagnostic');
      document.getElementById('import').onclick=async()=>{try{const data=await window.techLeadHub.configuration.importEnv();if(data){document.getElementById('databaseUrl').value=data.databaseUrl||'';document.getElementById('systemConfigKey').value=data.systemConfigKey||'';diagnostic.textContent='Arquivo selecionado. Confira os campos antes de salvar.'}}catch(e){error.textContent=e?.message||'Falha ao ler arquivo';error.style.display='block'}};
      document.getElementById('diagnose').onclick=async()=>{diagnostic.textContent='Verificando conectividade...';try{const result=await window.techLeadHub.configuration.diagnoseDatabase(document.getElementById('databaseUrl').value);diagnostic.textContent=result.message}catch(e){diagnostic.textContent='Diagnóstico indisponível.'}};
      document.getElementById('save').onclick=async()=>{error.style.display='none';try{const data={databaseUrl:document.getElementById('databaseUrl').value,systemConfigKey:document.getElementById('systemConfigKey').value};const check=await window.techLeadHub.configuration.diagnoseDatabase(data.databaseUrl);if(!check.ok)throw new Error(check.message);await window.techLeadHub.configuration.save(data);window.close()}catch(e){error.textContent=e?.message||String(e);error.style.display='block'}};
    </script></body></html>`;

    setupWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    setupWindow.once("ready-to-show", () => setupWindow?.show());
    setupWindow.on("closed", () => {
      setupWindow = null;
      resolve(readSecureValue("databaseUrl"));
    });
  });
}

async function askUserForDatabaseConfiguration() {
  const response =
    await dialog.showMessageBox(
      {
        type:
          "info",

        title:
          APP_NAME,

        message:
          "Configuração inicial necessária",

        detail:
          "Selecione o arquivo de provisionamento .env fornecido para o TechLead Hub. A conexão com o banco será importada e armazenada de forma criptografada pelo Windows nesta conta de usuário.",

        buttons: [
          "Selecionar arquivo .env",
          "Fechar",
        ],

        defaultId:
          0,

        cancelId:
          1,

        noLink:
          true,
      }
    );

  if (
    response.response !==
      0
  ) {
    return null;
  }

  const selection =
    await dialog.showOpenDialog(
      {
        title:
          "Selecionar configuração do TechLead Hub",

        properties: [
          "openFile",
        ],

        filters: [
          {
            name:
              "Arquivos de configuração",

            extensions: [
              "env",
            ],
          },

          {
            name:
              "Todos os arquivos",

            extensions: [
              "*",
            ],
          },
        ],
      }
    );

  if (
    selection.canceled ||
    selection.filePaths.length ===
      0
  ) {
    return null;
  }

  const selectedFile =
    selection.filePaths[0];

  if (
    !selectedFile
  ) {
    return null;
  }

  const databaseUrl =
    readDatabaseUrlFromFile(
      selectedFile
    );

  if (
    !databaseUrl
  ) {
    await dialog.showMessageBox(
      {
        type:
          "error",

        title:
          APP_NAME,

        message:
          "DATABASE_URL não encontrada",

        detail:
          "O arquivo selecionado não possui uma configuração DATABASE_URL válida.",

        buttons: [
          "Fechar",
        ],
      }
    );

    return null;
  }

  try {
    saveDatabaseUrl(
      databaseUrl
    );

    await dialog.showMessageBox(
      {
        type:
          "info",

        title:
          APP_NAME,

        message:
          "Configuração importada com sucesso",

        detail:
          "A conexão foi armazenada de forma protegida nesta conta do Windows. O arquivo de provisionamento pode ser removido da máquina após esta configuração.",

        buttons: [
          "Continuar",
        ],
      }
    );

    return databaseUrl;
  } catch (error) {
    console.error(
      "[desktop] Falha ao proteger a configuração:",
      error
    );

    await dialog.showMessageBox(
      {
        type:
          "error",

        title:
          APP_NAME,

        message:
          "Não foi possível proteger a configuração.",

        detail:
          "A proteção segura de credenciais do Windows não está disponível ou não pôde ser utilizada. Nenhuma credencial será gravada em texto puro pelo aplicativo.",

        buttons: [
          "Fechar",
        ],
      }
    );

    return null;
  }
}

async function resolveDatabaseUrl() {
  /*
   * 1. Variável recebida pelo processo.
   */
  const environmentDatabaseUrl =
    process.env.DATABASE_URL
      ?.trim();

  if (
    environmentDatabaseUrl
  ) {
    console.log(
      "[desktop] DATABASE_URL recebida pelo ambiente."
    );

    return environmentDatabaseUrl;
  }

  /*
   * 2. Armazenamento seguro.
   *
   * Em atualizações, a configuração já validada pelo usuário sempre
   * prevalece sobre o provisionamento do instalador.
   */
  const secureDatabaseUrl =
    readSecureValue(
      "databaseUrl"
    );

  if (
    secureDatabaseUrl
  ) {
    console.log(
      "[desktop] Configuração segura do banco carregada."
    );

    return secureDatabaseUrl;
  }

  /*
   * 3. Provisionamento do instalador para primeira execução.
   *
   * O workflow gera provisioned-config.ts somente no runner. O valor
   * compilado é usado apenas quando esta conta do Windows ainda não
   * possui DATABASE_URL no safeStorage.
   */
  if (PROVISIONED_DATABASE_URL.trim()) {
    saveDatabaseUrl(PROVISIONED_DATABASE_URL.trim());
    console.log("[desktop] Conexão inicial do banco provisionada pelo instalador.");
    return PROVISIONED_DATABASE_URL.trim();
  }

  /*
   * 4. Migração automática das versões antigas que
   * mantinham DATABASE_URL em config.env.
   */
  const migratedDatabaseUrl =
    migrateLegacyEnvValue(
      "DATABASE_URL",
      "databaseUrl"
    );

  if (
    migratedDatabaseUrl
  ) {
    return migratedDatabaseUrl;
  }

  /*
   * 5. Desenvolvimento: backend/.env continua permitido.
   *
   * O arquivo não é empacotado e permanece fora do Git.
   */
  if (
    !app.isPackaged
  ) {
    const developmentDatabaseUrl =
      readDatabaseUrlFromFile(
        getDevelopmentEnvPath()
      );

    if (
      developmentDatabaseUrl
    ) {
      console.log(
        "[desktop] Configuração de desenvolvimento carregada."
      );

      return developmentDatabaseUrl;
    }
  }

  /*
   * 6. Primeira execução da versão instalada.
   */
  return showIntegratedSetup();
}

/* =========================================================
   BACKEND
========================================================= */

function startBackend(
  databaseUrl: string,
  jwtSecret: string,
  azure: AzureConfiguration,
  email: EmailConfiguration,
  microsoft: MicrosoftConfiguration,
) {
  if (backendProcess) {
    return;
  }

  const backendRoot =
    getBackendRoot();

  const backendEntry =
    getBackendEntry();

  if (
    !fs.existsSync(
      backendEntry
    )
  ) {
    throw new Error(
      `Backend não encontrado em ${backendEntry}`
    );
  }

  console.log(
    "[desktop] Backend:",
    backendEntry
  );
  writeStartupLog("desktop", `Backend: ${backendEntry}`);

  startedBackendHere =
    true;
  backendStopRequested = false;

  backendProcess =
    spawn(
      process.execPath,
      [
        backendEntry,
      ],
      {
        cwd:
          backendRoot,

        env: {
          ...process.env,

          DATABASE_URL:
            databaseUrl,

          JWT_SECRET:
            jwtSecret,

          SYSTEM_CONFIG_KEY:
            resolveSystemConfigKey(),

          AZURE_DEVOPS_ORGANIZATION:
            azure.organization,

          AZURE_DEVOPS_PROJECT:
            azure.project,

          AZURE_DEVOPS_WIKI:
            azure.wiki,

          AZURE_DEVOPS_PAT:
            azure.pat,

          MICROSOFT_TENANT_ID: microsoft.tenantId,
          MICROSOFT_CLIENT_ID: microsoft.clientId,
          SHAREPOINT_SITE_URL: microsoft.sharePointSiteUrl,
          SHAREPOINT_BPMN_SITE_URL: microsoft.bpmnSiteUrl,

          SMTP_HOST:
            email.host,
          SMTP_PORT:
            email.port,
          SMTP_SECURE:
            email.secure,
          SMTP_USER:
            email.user,
          SMTP_PASSWORD:
            email.password,
          SMTP_FROM:
            email.from,
          PASSWORD_RESET_URL:
            `http://localhost:${BACKEND_PORT}/login`,

          ELECTRON_RUN_AS_NODE:
            "1",

          NODE_ENV:
            "production",

          APP_VERSION:
            app.getVersion(),

          HOST:
            BACKEND_HOST,

          PORT:
            String(
              BACKEND_PORT
            ),
        },

        windowsHide:
          true,

        stdio: [
          "ignore",
          "pipe",
          "pipe",
        ],
      }
    );

  backendProcess.stdout?.on(
    "data",
    (
      data: Buffer
    ) => {
      const message =
        data
          .toString()
          .trim();

      if (message) {
        writeStartupLog("backend stdout", message);
        console.log(
          `[backend] ${message}`
        );
      }
    }
  );

  backendProcess.stderr?.on(
    "data",
    (
      data: Buffer
    ) => {
      const message =
        data
          .toString()
          .trim();

      if (message) {
        writeStartupLog("backend stderr", message);
        console.error(
          `[backend] ${message}`
        );
      }
    }
  );

  backendProcess.on(
    "error",
    (error) => {
      writeStartupLog("backend spawn error", `${error.name}: ${error.message}`);
      console.error(
        "[desktop] Falha ao iniciar backend:",
        error
      );
    }
  );

  backendProcess.on(
    "exit",
    (code, signal) => {
      writeStartupLog("backend exit", `code=${code ?? "null"}; signal=${signal ?? "none"}`);
      console.log(`[desktop] Backend finalizado. Code=${code}, Signal=${signal}`);
      backendProcess = null;
      if (isQuitting || backendStopRequested || !startedBackendHere) return;
      console.warn("[desktop] Backend encerrou inesperadamente; recuperação automática limitada ativada.");
      if (backendRestartTimer || backendRestartAttempts >= 5) {
        if (backendRestartAttempts >= 5) console.error("[desktop] Limite de cinco reinicializações automáticas atingido. Reinicie o Desktop para nova tentativa.");
        return;
      }
      const delay = Math.min(30_000, 2000 * Math.pow(2, backendRestartAttempts++));
      backendRestartTimer = setTimeout(() => {
        backendRestartTimer = null;
        if (isQuitting || backendStopRequested || backendProcess) return;
        void checkBackendHealth().then((online) => {
          if (online || isQuitting || backendStopRequested || backendProcess) return;
          try {
            startBackend(databaseUrl, jwtSecret, azure, email, microsoft);
          } catch (error) {
            console.error("[desktop] Falha na reinicialização automática do backend:", error instanceof Error ? error.name : "erro desconhecido");
          }
        }).catch(() => undefined);
      }, delay);
    }
  );
}

/* =========================================================
   FINALIZAÇÃO DO BACKEND
========================================================= */

function stopBackend() {
  backendStopRequested = true;
  if (backendRestartTimer) clearTimeout(backendRestartTimer);
  backendRestartTimer = null;
  if (
    !backendProcess ||
    !startedBackendHere
  ) {
    return;
  }

  console.log(
    "[desktop] Encerrando backend..."
  );

  try {
    backendProcess.kill();
  } catch (error) {
    console.error(
      "[desktop] Erro ao encerrar backend:",
      error
    );
  }

  backendProcess =
    null;

  startedBackendHere =
    false;
}

/* =========================================================
   HTTP / HEALTH / READINESS
========================================================= */

type HttpProbe = {
  status: number | null;
  body: string | null;
};

function requestProbe(
  url: string
) {
  return new Promise<HttpProbe>(
    (resolve) => {
      let settled =
        false;

      const finish = (
        value: HttpProbe
      ) => {
        if (settled) {
          return;
        }

        settled =
          true;

        resolve(value);
      };

      const transport = new URL(url).protocol === "https:" ? https : http;
      const request =
        transport.get(
          url,
          {
            headers: {
              Accept:
                "application/json",
            },
          },
          (response) => {
            const chunks: Buffer[] = [];

            response.on("data", (chunk: Buffer | string) => {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            });

            response.on("end", () => {
              finish({
                status: response.statusCode ?? null,
                body: chunks.length ? Buffer.concat(chunks).toString("utf8") : null,
              });
            });
          }
        );

      request.setTimeout(
        HTTP_REQUEST_TIMEOUT,
        () => {
          request.destroy();

          finish({ status: null, body: null });
        }
      );

      request.on(
        "error",
        () => {
          finish({ status: null, body: null });
        }
      );
    }
  );
}

async function allowExistingBackend() {
  if (USE_CENTRAL_SERVER) return true;
  const probe = await requestProbe(HEALTH_URL + "/live");
  let version = "";
  try {
    const live = JSON.parse(probe.body || "{}");
    if (typeof live?.version === "string") version = live.version.trim().slice(0, 80);
  } catch { /* Servidores antigos podem não fornecer a versão. */ }
  // Um checkout de desenvolvimento pode ter o mesmo número da versão instalada
  // e ainda assim servir uma interface ou API diferente na porta local.
  if (app.isPackaged && version === app.getVersion()) return true;
  const choice = await dialog.showMessageBox({
    type: "warning", title: APP_NAME,
    message: `Outro serviço está usando a porta ${BACKEND_PORT}.`,
    detail: !app.isPackaged
      ? "O Hub encontrou um servidor já ativo. Ele pode exibir uma versão anterior mesmo após a compilação. Para usar a cópia do VS Code, feche o Hub na bandeja, pare o servidor local e execute npm run dev no diretório desktop novamente."
      : `Serviço local ${version || "sem versão identificada"} · Aplicativo ${app.getVersion()}\n\nO Hub pode exibir uma versão diferente. Se estiver desenvolvendo pelo VS Code, pare o backend e o frontend nos terminais e abra o Hub novamente.`,
    buttons: ["Fechar o Hub", "Usar o serviço existente"], defaultId: 0, cancelId: 0,
  });
  return choice.response === 1;
}

async function checkBackendHealth() {
  const probe =
    await requestProbe(
      HEALTH_URL
    );

  return Boolean(
    probe.status &&
    probe.status >= 200 &&
    probe.status < 300
  );
}

async function warnIfIntegrationConfigurationNeedsRecovery() {
  const probe = await requestProbe(HEALTH_URL);
  if (!probe.body) return;

  try {
    const payload = JSON.parse(probe.body) as { integrationsConfiguration?: string };
    if (payload.integrationsConfiguration !== "unreadable") return;
  } catch {
    return;
  }

  await dialog.showMessageBox({
    type: "warning",
    title: APP_NAME,
    message: "As integrações precisam recuperar a chave de criptografia.",
    detail: "O banco está acessível, mas as credenciais Azure/Movidesk não puderam ser descriptografadas. Os dados permanecem preservados. Abra Configurações > Diagnóstico e informe a SYSTEM_CONFIG_KEY original usada quando as credenciais foram salvas. Não grave novas credenciais antes da recuperação.",
    buttons: ["Entendi"],
  });
}

async function getBackendReadyProbe() {
  return requestProbe(
    READY_URL
  );
}

async function checkBackendReady() {
  const probe =
    await getBackendReadyProbe();

  return Boolean(
    probe.status &&
    probe.status >= 200 &&
    probe.status < 300
  );
}

async function waitFor(
  check: () => Promise<boolean>,
  timeout: number
) {
  const startedAt =
    Date.now();

  while (
    Date.now() -
      startedAt <
    timeout
  ) {
    if (
      await check()
    ) {
      return true;
    }

    await delay(
      HEALTH_CHECK_INTERVAL
    );
  }

  return false;
}

function waitForBackendHealth() {
  return waitFor(
    checkBackendHealth,
    BACKEND_START_TIMEOUT
  );
}

function waitForBackendReady() {
  return waitFor(
    checkBackendReady,
    DATABASE_READY_TIMEOUT
  );
}

function delay(
  milliseconds: number
) {
  return new Promise<void>(
    (resolve) => {
      setTimeout(
        resolve,
        milliseconds
      );
    }
  );
}

/* =========================================================
   JANELA PRINCIPAL
========================================================= */

function isInternalUrl(
  rawUrl: string
) {
  try {
    const target =
      new URL(rawUrl);

    const appOrigin =
      new URL(
        APP_URL
      ).origin;

    return (
      target.origin ===
      appOrigin
    );
  } catch {
    return false;
  }
}

function isExternalHttpUrl(
  rawUrl: string
) {
  try {
    const target =
      new URL(rawUrl);

    return (
      target.protocol ===
        "http:" ||
      target.protocol ===
        "https:"
    );
  } catch {
    return false;
  }
}

function getWindowMetrics() {
  const display =
    screen.getPrimaryDisplay();

  const {
    width,
    height,
  } =
    display.workAreaSize;

  const compactScreen =
    width < 1600 ||
    height < 900;

  return {
    width:
      Math.min(
        1440,
        Math.max(
          1100,
          Math.floor(
            width * 0.94
          )
        )
      ),

    height:
      Math.min(
        900,
        Math.max(
          700,
          Math.floor(
            height * 0.94
          )
        )
      ),

    zoomFactor:
      compactScreen
        ? 0.9
        : 1,
  };
}

async function ensureTray() {
  if (tray || process.platform !== "win32") return;
  try {
    const iconPath = path.join(app.getAppPath(), "assets", "hub-icon.png");
    const appIcon = nativeImage.createFromPath(iconPath);
    const icon = appIcon.isEmpty()
      ? await app.getFileIcon(process.execPath, { size: "small" })
      : appIcon;
    tray = new Tray(icon);
    tray.setToolTip(APP_NAME);
    const show = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    };
    tray.on("double-click", show);
    tray.on("click", show);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Abrir TechLead Hub", click: show },
      { type: "separator" },
      { label: "Sair completamente", click: () => {
        isQuitting = true;
        app.quit();
      } },
    ]));
  } catch (error) {
    // Se não houver bandeja disponível, preservar o encerramento normal.
    console.warn("[desktop] Não foi possível iniciar ícone de bandeja.");
  }
}

function renderStartupStatus() {
  if (!startupWindow || startupWindow.isDestroyed() || startupWindow.webContents.isDestroyed()) return;
  const status = JSON.stringify(startupStatus);
  void startupWindow.webContents.executeJavaScript(
    `const statusNode=document.getElementById("startup-status");if(statusNode)statusNode.textContent=${status};`
  ).catch(() => undefined);
}

function updateStartupStatus(status: string) {
  startupStatus = status;
  writeStartupLog("startup", status);
  if (startupWindow && !startupWindow.isDestroyed()) {
    startupWindow.setProgressBar(0.5, { mode: "indeterminate" });
    renderStartupStatus();
  }
}

function showStartupWindow() {
  if (startupWindow && !startupWindow.isDestroyed()) return;
  startupStatus = "Preparando o TechLead Hub…";
  startupWindow = new BrowserWindow({
    width: 460,
    height: 250,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    center: true,
    backgroundColor: "#081521",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  startupWindow.setMenuBarVisibility(false);
  startupWindow.webContents.on("did-finish-load", renderStartupStatus);
  startupWindow.once("ready-to-show", () => {
    if (!startupWindow || startupWindow.isDestroyed()) return;
    startupWindow.setProgressBar(0.5, { mode: "indeterminate" });
    startupWindow.show();
    renderStartupStatus();
  });
  startupWindow.on("closed", () => { startupWindow = null; });

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Iniciando TechLead Hub</title><style>
    *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0}body{display:grid;place-items:center;background:radial-gradient(ellipse at 20% 0%,rgba(15,120,107,.23),transparent 55%),#081521;color:#e9f3f7;font:14px "Segoe UI",Arial,sans-serif}.card{width:100%;padding:34px 38px;text-align:center}.brand{display:flex;align-items:center;justify-content:center;gap:11px;margin-bottom:19px;color:#c2d2dc;font-size:12px;font-weight:800;letter-spacing:2px;text-transform:uppercase}.logo{display:grid;place-items:center;width:34px;height:34px;border:1px solid #16c784;border-radius:11px;color:#16c784;font-size:20px;font-weight:900;box-shadow:0 0 20px rgba(22,199,132,.13)}h1{margin:0 0 9px;font-size:21px;letter-spacing:-.3px}.status{min-height:22px;color:#a9beca;font-size:13px}.track{height:5px;margin:22px auto 12px;overflow:hidden;border-radius:99px;background:#173043}.bar{width:38%;height:100%;border-radius:inherit;background:linear-gradient(90deg,#0abf78,#39edaa);box-shadow:0 0 15px rgba(22,199,132,.38);animation:loading 1.45s ease-in-out infinite}@keyframes loading{0%{transform:translateX(-110%)}100%{transform:translateX(290%)}}.hint{color:#708a99;font-size:11px}@media(prefers-reduced-motion:reduce){.bar{animation-duration:3s}}
    </style></head><body><main class="card"><div class="brand"><span class="logo">H</span><span>Hub Suporte Simer</span></div><h1>Iniciando sua central de trabalho</h1><div id="startup-status" class="status">Preparando o TechLead Hub…</div><div class="track" role="progressbar" aria-label="Carregando"><div class="bar"></div></div><div class="hint">Aguarde enquanto conectamos os serviços e seus dados.</div></main></body></html>`;
  const url = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  void startupWindow.loadURL(url).catch((error) => writeStartupLog("startup-window", error instanceof Error ? error.message : error));
  writeStartupLog("desktop", `Iniciando ${APP_NAME} ${app.getVersion()}`);
}

function closeStartupWindow() {
  if (!startupWindow || startupWindow.isDestroyed()) return;
  startupWindow.setProgressBar(-1);
  startupWindow.close();
  startupWindow = null;
}

function createWindow() {
  const metrics =
    getWindowMetrics();

  mainWindow =
    new BrowserWindow({
      width:
        metrics.width,

      height:
        metrics.height,

      minWidth:
        1024,

      minHeight:
        650,

      show:
        false,

      title:
        APP_NAME,

      icon:
        path.join(app.getAppPath(), "assets", "hub-icon.png"),

      backgroundColor:
        "#f5f7fa",

      autoHideMenuBar:
        true,

      webPreferences: {
        preload:
          path.join(
            __dirname,
            "preload.js"
          ),

        contextIsolation:
          true,

        nodeIntegration:
          false,

        sandbox:
          true,

        webSecurity:
          true,
        // Keep notification polling and meeting reminders active in the tray.
        backgroundThrottling: false,
      },
    });

  if (process.platform === "win32") {
    enableWindowFullscreen(mainWindow);
  }

  mainWindow.on("close", (event) => {
    if (process.platform === "win32" && tray && !isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  /*
   * Mantém o layout mais confortável em notebooks menores,
   * equivalente ao zoom de 90% que já vinha funcionando bem.
   */
  mainWindow.webContents.setZoomFactor(
    metrics.zoomFactor
  );

  mainWindow.webContents.setWindowOpenHandler(
    ({ url }) => {
      if (
        isExternalHttpUrl(
          url
        )
      ) {
        void shell.openExternal(
          url
        );
      }

      return {
        action:
          "deny",
      };
    }
  );

  mainWindow.webContents.on(
    "will-navigate",
    (
      event,
      url
    ) => {
      if (
        isInternalUrl(
          url
        )
      ) {
        return;
      }

      event.preventDefault();

      if (
        isExternalHttpUrl(
          url
        )
      ) {
        void shell.openExternal(
          url
        );
      }
    }
  );

  mainWindow.webContents.on(
    "render-process-gone",
    (
      _event,
      details
    ) => {
      console.error(
        "[desktop] Renderer encerrado:",
        details.reason
      );
    }
  );

  void mainWindow
    .loadURL(
      APP_URL
    )
    .catch(
      async (
        error
      ) => {
        writeStartupLog("desktop error", error instanceof Error ? error.stack ?? error.message : error);
        closeStartupWindow();
        console.error(
          "[desktop] Falha ao carregar interface:",
          error
        );

        await dialog.showMessageBox(
          {
            type:
              "error",

            title:
              APP_NAME,

            message:
              "Não foi possível carregar a interface.",

            detail:
              "O backend iniciou, mas a interface do TechLead Hub não pôde ser carregada.",

            buttons: [
              "Fechar",
            ],
          }
        );

        app.quit();
      }
    );

  mainWindow.once(
    "ready-to-show",
    () => {
      mainWindow?.show();

      mainWindow?.focus();
      closeStartupWindow();

      mainWindow
        ?.webContents
        .send(
          "updater:state",
          updateState
        );
    }
  );

  mainWindow.on(
    "closed",
    () => {
      mainWindow =
        null;
    }
  );
}

/* =========================================================
   INICIALIZAÇÃO
========================================================= */

async function bootstrap() {
  showStartupWindow();
  updateStartupStatus("Verificando conexão com o Hub…");

  if (USE_CENTRAL_SERVER) {
    updateStartupStatus("Aguardando o servidor central…");
    console.log(`[desktop] Usando servidor central: ${APP_URL}`);
    const centralReady = await waitForBackendReady();
    if (!centralReady) {
      closeStartupWindow();
      const result = await dialog.showMessageBox({
        type: "error",
        title: APP_NAME,
        message: "O servidor central do TechLead Hub não está disponível.",
        detail: startupFailureDetails(`Não foi possível acessar ${APP_URL}. Verifique a rede/VPN e tente novamente.`),
        buttons: ["Abrir log", "Fechar"],
      });
      if (result.response === 0) await openStartupLog();
      app.quit();
      return;
    }
    createWindow();
    void warnIfIntegrationConfigurationNeedsRecovery();
    scheduleInitialUpdateCheck();
    return;
  }

  /*
   * Garante um segredo persistente para autenticação do backend.
   * Instalações antigas são migradas automaticamente.
   */
  let jwtSecret: string;
  try {
    updateStartupStatus("Carregando as configurações protegidas…");
    jwtSecret = resolveJwtSecret();
  } catch (error) {
    writeStartupLog("configuration", error instanceof Error ? error.message : error);
    closeStartupWindow();
    await dialog.showMessageBox({
      type: "error",
      title: APP_NAME,
      message: "Não foi possível ler a configuração local do TechLead Hub.",
      detail: startupFailureDetails(error instanceof Error ? error.message : "O arquivo local foi preservado. Recupere-o antes de iniciar para evitar substituir credenciais existentes."),
      buttons: ["Fechar"],
    });
    app.quit();
    return;
  }

  /*
   * Se já houver uma instância válida do backend na porta 3333
   * e ela conseguir consultar o banco, apenas reutilizamos.
   */
  updateStartupStatus("Verificando se o backend já está ativo…");
  const backendAlreadyReady = await checkBackendReady();

  if (
    backendAlreadyReady
  ) {
    if (!await allowExistingBackend()) { app.quit(); return; }
    console.log(
      "[desktop] Backend já estava online e conectado ao banco."
    );

    createWindow();

    void warnIfIntegrationConfigurationNeedsRecovery();

    scheduleInitialUpdateCheck();

    return;
  }

  /*
   * Se existe um processo respondendo na porta, mas o banco ainda não
   * está pronto, não iniciamos uma segunda instância. Isso ocorre, por
   * exemplo, após atualização/reinício enquanto o backend anterior ainda
   * está encerrando ou quando ele iniciou em modo degradado.
   */
  updateStartupStatus("Verificando a disponibilidade do serviço…");
  const backendAlreadyOnline = await checkBackendHealth();

  if (backendAlreadyOnline) {
    if (!await allowExistingBackend()) { app.quit(); return; }
    console.log(
      "[desktop] Backend já está respondendo; aguardando somente a prontidão do banco."
    );

    updateStartupStatus("O serviço iniciou. Aguardando conexão com o banco…");
    const existingDatabaseReady =
      await waitForBackendReady();

    if (existingDatabaseReady) {
      createWindow();
      void warnIfIntegrationConfigurationNeedsRecovery();
      scheduleInitialUpdateCheck();
      return;
    }

    closeStartupWindow();
    const result = await dialog.showMessageBox({
      type: "error",
      title: APP_NAME,
      message: "O serviço iniciou, mas a conexão com o banco não ficou pronta.",
      detail:
        startupFailureDetails("A porta 3333 está respondendo. Verifique a conexão com o PostgreSQL, a rede/VPN e a porta 5432. O Hub não iniciará uma segunda instância do backend."),
      buttons: ["Abrir log", "Fechar"],
    });
    if (result.response === 0) await openStartupLog();

    app.quit();
    return;
  }

  const databaseUrl =
    await resolveDatabaseUrl();

  if (!databaseUrl) {
    closeStartupWindow();
    await dialog.showMessageBox(
      {
        type:
          "warning",

        title:
          APP_NAME,

        message:
          "Configuração do banco não informada.",

        detail:
          "O TechLead Hub será encerrado. Ao abrir novamente, você poderá selecionar o arquivo de configuração.",

        buttons: [
          "Fechar",
        ],
      }
    );

    app.quit();

    return;
  }

  updateStartupStatus("Iniciando os serviços locais…");
  startBackend(
    databaseUrl,
    jwtSecret,
    resolveAzureConfiguration(),
    resolveEmailConfiguration(),
    resolveMicrosoftConfiguration(),
  );

  const backendOnline =
    await waitForBackendHealth();

  if (
    !backendOnline
  ) {
    closeStartupWindow();
    const failure = await dialog.showMessageBox(
      {
        type:
          "error",

        title:
          APP_NAME,

        message:
          backendProcess ? "O serviço ainda está iniciando." : "O serviço encerrou antes de ficar disponível.",

        detail:
          startupFailureDetails(`O backend não respondeu na porta ${BACKEND_PORT} em até ${Math.round(BACKEND_START_TIMEOUT / 1000)} segundos. Consulte o log para ver a etapa e o erro retornado.`),

        buttons: [
          "Abrir log",
          "Recuperar configurações",
          "Fechar",
        ],
        defaultId: 0,
        cancelId: 2,
      }
    );

    if (failure.response === 0) {
      await openStartupLog();
      app.quit();
      return;
    }

    if (failure.response === 1) {
      stopBackend();
      const corrected = await showIntegratedSetup();
      if (corrected) {
        isQuitting = true;
        app.relaunch();
        app.exit(0);
        return;
      }
    }
    app.quit();

    return;
  }

  console.log(
    "[desktop] Backend online. Validando banco de dados..."
  );

  updateStartupStatus("Conectando ao banco e preparando os dados…");
  const databaseReady =
    await waitForBackendReady();

  if (
    !databaseReady
  ) {
    closeStartupWindow();
    const readyProbe = await getBackendReadyProbe();
    let diagnostic =
      "O backend foi iniciado, mas o PostgreSQL não respondeu corretamente.";

    if (readyProbe.body) {
      try {
        const payload = JSON.parse(readyProbe.body) as {
          database?: string;
          error?: string;
          message?: string;
        };
        const detail = payload.error ?? payload.message;
        if (detail) {
          diagnostic += ` Diagnóstico: ${detail}`;
        } else if (payload.database) {
          diagnostic += ` Estado do banco: ${payload.database}.`;
        }
      } catch {
        diagnostic += " O endpoint de readiness respondeu sem detalhes estruturados.";
      }
    }

    const response = await dialog.showMessageBox(
      {
        type:
          "error",

        title:
          APP_NAME,

        message:
          "O banco de dados ainda não ficou pronto.",

        detail:
          startupFailureDetails(`${diagnostic} Verifique se esta máquina alcança o PostgreSQL pela rede/VPN e se a porta 5432 está liberada.`),

        buttons: ["Abrir log", "Reconfigurar", "Fechar"],
        defaultId: 0,
        cancelId: 2,
      }
    );

    if (response.response === 0) {
      await openStartupLog();
      app.quit();
      return;
    }

    stopBackend();
    if (response.response === 1) {
      const correctedDatabaseUrl = await showIntegratedSetup();

      if (correctedDatabaseUrl) {
        isQuitting = true;
        app.relaunch();
        app.exit(0);
        return;
      }
    }

    app.quit();

    return;
  }

  console.log(
    "[desktop] Backend e banco de dados prontos."
  );

  updateStartupStatus("Tudo pronto. Abrindo o TechLead Hub…");
  createWindow();

  void warnIfIntegrationConfigurationNeedsRecovery();

  scheduleInitialUpdateCheck();
}

/* =========================================================
   INSTÂNCIA ÚNICA
========================================================= */

const gotSingleInstanceLock =
  app.requestSingleInstanceLock();

if (process.platform === "win32") {
  app.setAppUserModelId(APP_USER_MODEL_ID);
}

if (
  !gotSingleInstanceLock
) {
  if (!app.isPackaged) {
    console.warn("[desktop] O Hub já está aberto. Saia pelo ícone da bandeja e execute npm run dev novamente para carregar a nova compilação.");
  }
  app.quit();
} else {
  app.on(
    "second-instance",
    () => {
      if (
        !mainWindow
      ) {
        return;
      }

      if (
        mainWindow.isMinimized()
      ) {
        mainWindow.restore();
      }

      mainWindow.show();

      mainWindow.focus();
    }
  );

  app
    .whenReady()
    .then(
      async () => {
        registerIpcHandlers();

        configureAutoUpdater();

        await ensureTray();
        await bootstrap();
      }
    )
    .catch(
      async (
        error
      ) => {
        writeStartupLog("desktop error", error instanceof Error ? error.stack ?? error.message : error);
        closeStartupWindow();
        console.error(
          "[desktop] Erro durante inicialização:",
          error
        );

        const failure = await dialog.showMessageBox(
          {
            type:
              "error",

            title:
              APP_NAME,

            message:
              "O TechLead Hub não conseguiu iniciar.",

            detail:
              startupFailureDetails(error instanceof Error ? error.message : String(error)),

            buttons: [
              "Abrir log",
              "Fechar",
            ],
          }
        );

        if (failure.response === 0) await openStartupLog();

        app.quit();
      }
    );

  app.on(
    "activate",
    () => {
      if (
        BrowserWindow
          .getAllWindows()
          .length === 0
      ) {
        void checkBackendReady()
          .then(
            (
              ready
            ) => {
              if (ready) {
                createWindow();
              } else {
                return bootstrap();
              }
            }
          );
      }
    }
  );
}

/* =========================================================
   ENCERRAMENTO
========================================================= */

app.on(
  "before-quit",
  () => {
    isQuitting =
      true;

    stopBackend();
  }
);

app.on(
  "window-all-closed",
  () => {
    if (
      process.platform !==
      "darwin"
    ) {
      app.quit();
    }
  }
);

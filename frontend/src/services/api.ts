import axios from "axios";
import { BackendAvailability } from "./backendAvailability";
import { isSameSession } from "./sessionToken";

import type {
  AxiosError,
  InternalAxiosRequestConfig,
} from "axios";

/*
 * Em produção Web e no Desktop empacotado, frontend e backend são
 * servidos pela mesma origem. O endereço absoluto continua disponível
 * via VITE_API_URL para desenvolvimento ou topologias separadas.
 */
const DEFAULT_API_URL =
  "/api";

const API_URL =
  import.meta.env
    .VITE_API_URL?.trim() ||
  DEFAULT_API_URL;

const ACCESS_TOKEN_KEY =
  "techlead-hub.access-token";

declare module "axios" {
  interface InternalAxiosRequestConfig {
    hubSessionGeneration?: number;
  }
}

let sessionGeneration = 0;
function notifySessionChanged() {
  sessionGeneration++;
  window.dispatchEvent(new Event("techlead-hub:session-changed"));
}

function obsoleteRequest(config?: InternalAxiosRequestConfig) {
  return config?.hubSessionGeneration !== undefined && config.hubSessionGeneration !== sessionGeneration;
}

/* =========================================================
   STORAGE DA SESSÃO
========================================================= */

export function getAccessToken() {
  try {
    const current = sessionStorage.getItem(
      ACCESS_TOKEN_KEY
    );
    if (current) return current;
    const legacy = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (legacy) {
      sessionStorage.setItem(ACCESS_TOKEN_KEY, legacy);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
    }
    return legacy;
  } catch {
    return null;
  }
}

export function setAccessToken(
  token:
    string,
  options: { renewal?: boolean } = {},
) {
  try {
    const sameSession = options.renewal && isSameSession(getAccessToken(), token);
    sessionStorage.setItem(
      ACCESS_TOKEN_KEY,
      token
    );
    if (!sameSession) notifySessionChanged();
  } catch {
    console.warn(
      "[auth] Não foi possível armazenar o token."
    );
  }
}

export function removeAccessToken() {
  try {
    sessionStorage.removeItem(
      ACCESS_TOKEN_KEY
    );
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    notifySessionChanged();
  } catch {
    console.warn(
      "[auth] Não foi possível remover o token."
    );
  }
}

/* =========================================================
   INSTÂNCIA AXIOS
========================================================= */

export const api =
  axios.create({
    baseURL:
      API_URL,

    timeout:
      15000,

    headers: {
      Accept:
        "application/json",
    },
  });

const backendAvailability = new BackendAvailability(async () => {
  // Use a separate client so health checks cannot recursively trigger the interceptor.
  const baseUrl = API_URL.replace(/\/+$/, "").replace(/\/api$/, "");
  const { data } = await axios.get<{ status?: string; database?: string }>(`${baseUrl}/health`, {
    timeout: 5_000,
    headers: { Accept: "application/json" },
  });
  return (data?.status === "ok" || data?.status === "online") && data.database === "ready";
}, (unavailable) => {
  window.dispatchEvent(new CustomEvent(unavailable
    ? "techlead-hub:backend-unavailable"
    : "techlead-hub:backend-available"));
});

export function isBackendUnavailable() { return backendAvailability.isUnavailable(); }

/* =========================================================
   REQUEST INTERCEPTOR

   Injeta automaticamente:

   Authorization: Bearer <token>
========================================================= */

api.interceptors.request.use(
  (
    config:
      InternalAxiosRequestConfig
  ) => {
    const token =
      getAccessToken();

    if (token) {
      config.headers.Authorization =
        `Bearer ${token}`;
    }

    config.headers["X-Request-Id"] = cryptoRequestId();
    config.hubSessionGeneration = sessionGeneration;

    return config;
  },

  (error) =>
    Promise.reject(error)
);

/* =========================================================
   RESPONSE INTERCEPTOR

   Centraliza tratamento de sessão expirada.
========================================================= */

api.interceptors.response.use(
  (response) => {
    // A response from a previous login must never populate the new user's screen.
    if (obsoleteRequest(response.config)) {
      return Promise.reject(new axios.CanceledError("A sessão mudou durante a consulta.", response.config));
    }
    backendAvailability.reportSuccess();
    return response;
  },

  (
    error:
      AxiosError
  ) => {
    if (obsoleteRequest(error.config)) {
      return Promise.reject(new axios.CanceledError("A sessão mudou durante a consulta.", error.config));
    }
    const status =
      error.response
        ?.status;

    void backendAvailability.reportFailure({
      status,
      canceled: axios.isCancel(error) || error.code === "ERR_CANCELED",
    });

    /*
     * Não removemos token quando o próprio endpoint
     * de login retorna 401.
     */
    const requestUrl =
      error.config
        ?.url ??
      "";

    const isLoginRequest =
      requestUrl.includes(
        "/auth/login"
      );

    if (status === 404) {
      console.warn(
        `[api] 404 ${error.config?.method?.toUpperCase() ?? "REQUEST"} ${requestUrl || "(URL não identificada)"}`,
      );
    }

    if (status === 403) {
      const payload = error.response?.data as { permission?: string; message?: string } | undefined;
      window.dispatchEvent(new CustomEvent("techlead-hub:forbidden", {
        detail: {
          permission: payload?.permission,
          message: payload?.message || "Você não possui permissão para acessar esta rotina. Procure um administrador para solicitar a liberação do acesso.",
        },
      }));
    }

    const payload = error.response?.data as { error?: string; message?: string; code?: string } | undefined;
    const authFailure = status === 401 && (
      payload?.code === "SESSION_EXPIRED" ||
      payload?.code === "SESSION_INVALID" ||
      /sessão expirada|sessao expirada|sessão inválida|sessao invalida|token inválido|token invalido/i.test(payload?.error || payload?.message || "")
    );

    if (
      authFailure &&
      !isLoginRequest &&
      error.config?.headers.Authorization === `Bearer ${getAccessToken()}`
    ) {
      removeAccessToken();

      /*
       * O AuthContext escutará este evento.
       *
       * Dessa forma evitamos importar React ou navegar
       * diretamente dentro da camada de API.
       */
      window.dispatchEvent(
        new CustomEvent(
          "techlead-hub:unauthorized"
        )
      );
    }

    return Promise.reject(
      error
    );
  }
);

/* =========================================================
   HELPERS
========================================================= */

export function getApiBaseUrl() {
  return API_URL;
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { data?: { error?: string; message?: string } } }).response;
    const apiMessage = response?.data?.error ?? response?.data?.message;
    if (typeof apiMessage === "string" && apiMessage.trim()) return apiMessage;
  }
  if (axios.isAxiosError(error)) return fallback;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function cryptoRequestId() {
  try {
    return globalThis.crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

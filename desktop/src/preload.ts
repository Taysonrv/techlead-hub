import {
  contextBridge,
  ipcRenderer,
} from "electron";

/* =========================================================
   TIPOS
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

type UpdateStateListener = (
  state: UpdateState
) => void;

type ConfigurationInput = {
  databaseUrl: string;
  systemConfigKey?: string;
  organization: string;
  project: string;
  wiki: string;
  pat: string;
  movideskToken?: string;
  movideskUrl?: string;
  smtpHost?: string;
  smtpPort?: string;
  smtpSecure?: string;
  smtpUser?: string;
  smtpPassword?: string;
  smtpFrom?: string;
  tenantId?: string;
  clientId?: string;
  sharePointSiteUrl?: string;
  bpmnSiteUrl?: string;
};

/* =========================================================
   API SEGURA EXPOSTA AO REACT
========================================================= */

const techLeadHubApi = {
  /* =======================================================
     AMBIENTE
  ======================================================= */

  platform:
    process.platform,

  desktop:
    true,

  fullscreen: process.platform === "win32" ? {
    get: (): Promise<boolean> => ipcRenderer.invoke("window:fullscreen", "get"),
    toggle: (): Promise<boolean> => ipcRenderer.invoke("window:fullscreen", "toggle"),
    onChange: (listener: (active: boolean) => void) => {
      const receive = (_event: Electron.IpcRendererEvent, active: boolean) => listener(active);
      ipcRenderer.on("window:fullscreen-changed", receive);
      return () => { ipcRenderer.removeListener("window:fullscreen-changed", receive); };
    },
  } : undefined,

  /* =======================================================
     VERSÃO
  ======================================================= */

  getVersion:
    async (): Promise<string> => {
      return ipcRenderer.invoke(
        "app:get-version"
      );
    },

  configuration: {
    get: async () =>
      ipcRenderer.invoke("configuration:get"),

    diagnoseDatabase: async (databaseUrl: string): Promise<{ ok: boolean; message: string }> =>
      ipcRenderer.invoke("configuration:diagnose-database", databaseUrl),

    importEnv: async (): Promise<ConfigurationInput | null> =>
      ipcRenderer.invoke("configuration:import-env"),

    save: async (input: ConfigurationInput) =>
      ipcRenderer.invoke("configuration:save", input),

    recoverKey: async (candidate: string, legacyRekey = false): Promise<{ saved: boolean }> =>
      ipcRenderer.invoke("configuration:recover-key", { candidate, legacyRekey }),
  },

  startup: {
    get: async (): Promise<{ enabled: boolean }> => ipcRenderer.invoke("startup:get"),
    set: async (enabled: boolean): Promise<{ enabled: boolean }> => ipcRenderer.invoke("startup:set", enabled),
  },

  notifications: {
    onActivity: (listener: (active: boolean) => void) => {
      let initializing = true;
      const receive = (_event: Electron.IpcRendererEvent, active: boolean) => {
        initializing = false;
        listener(active);
      };
      ipcRenderer.on("notifications:activity", receive);
      void ipcRenderer.invoke("notifications:active").then(active => {
        if (initializing) listener(active);
      }).catch(() => {
        if (initializing) listener(document.visibilityState === "visible" && document.hasFocus());
      });
      return () => {
        initializing = false;
        ipcRenderer.removeListener("notifications:activity", receive);
      };
    },
    setChatUnread: (count: number) => ipcRenderer.send("notifications:chat-unread", count),
    onChatOpen: (listener: (key: string) => void) => {
      const receive = (_event: Electron.IpcRendererEvent, key: string) => listener(key);
      ipcRenderer.on("notifications:open-chat", receive);
      return () => { ipcRenderer.removeListener("notifications:open-chat", receive); };
    },
    show: async (notification: { key: string; title: string; body: string; silent: boolean }): Promise<boolean> =>
      ipcRenderer.invoke("notifications:show", notification),
  },

  /* =======================================================
     ATUALIZAÇÕES
  ======================================================= */

  updates: {
    getState:
      async (): Promise<UpdateState> => {
        return ipcRenderer.invoke(
          "updater:get-state"
        );
      },

    check:
      async (): Promise<UpdateState> => {
        return ipcRenderer.invoke(
          "updater:check"
        );
      },

    download:
      async (): Promise<UpdateState> => {
        return ipcRenderer.invoke(
          "updater:download"
        );
      },

    install:
      async (): Promise<boolean> => {
        return ipcRenderer.invoke(
          "updater:install"
        );
      },

    onStateChange: (
      listener:
        UpdateStateListener
    ) => {
      /*
       * Criamos um wrapper para não
       * expor o objeto Electron Event
       * ao renderer.
       */

      const handler = (
        _event:
          Electron.IpcRendererEvent,

        state:
          UpdateState
      ) => {
        listener(state);
      };

      ipcRenderer.on(
        "updater:state",
        handler
      );

      /*
       * Retorna função de unsubscribe.
       *
       * No React:
       *
       * useEffect(() => {
       *   const unsubscribe =
       *     window.techLeadHub
       *       .updates
       *       .onStateChange(...);
       *
       *   return unsubscribe;
       * }, []);
       */

      return () => {
        ipcRenderer.removeListener(
          "updater:state",
          handler
        );
      };
    },
  },
};

/* =========================================================
   CONTEXT BRIDGE
========================================================= */

contextBridge.exposeInMainWorld(
  "techLeadHub",
  techLeadHubApi
);

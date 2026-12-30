export {};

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

declare global {
  interface Window {
    techLeadHub?: {
      platform: string;

      desktop: boolean;

      fullscreen?: {
        get: () => Promise<boolean>;
        toggle: () => Promise<boolean>;
        onChange: (listener: (active: boolean) => void) => () => void;
      };

      getVersion: () =>
        Promise<string>;

      configuration: {
        get: () => Promise<{
          databaseConfigured: boolean;
          organization: string;
          project: string;
          wiki: string;
          patConfigured: boolean;
          smtpHost: string;
          smtpPort: string;
          smtpSecure: boolean;
          smtpUser: string;
          smtpFrom: string;
          smtpPasswordConfigured: boolean;
          emailConfigured: boolean;
          tenantId: string;
          clientId: string;
          sharePointSiteUrl: string;
          bpmnSiteUrl: string;
          microsoftConfigured: boolean;
        }>;

        importEnv: () => Promise<{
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
        } | null>;

        save: (input: {
          databaseUrl: string;
          organization: string;
          project: string;
          wiki: string;
          pat: string;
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
        }) => Promise<{
          success: boolean;
          restartRequired: boolean;
        }>;
        recoverKey: (candidate: string, legacyRekey?: boolean) => Promise<{ saved: boolean }>;
        diagnoseDatabase: (databaseUrl: string) => Promise<{ ok: boolean; message: string }>;
      };

      startup: {
        get: () => Promise<{ enabled: boolean }>;
        set: (enabled: boolean) => Promise<{ enabled: boolean }>;
      };

      notifications: {
        onActivity?: (listener: (active: boolean) => void) => () => void;
        setChatUnread?: (count: number) => void;
        onChatOpen?: (listener: (key: string) => void) => () => void;
        show: (notification: { key: string; title: string; body: string; silent: boolean }) => Promise<boolean>;
      };

      updates: {
        getState: () =>
          Promise<UpdateState>;

        check: () =>
          Promise<UpdateState>;

        download: () =>
          Promise<UpdateState>;

        install: () =>
          Promise<boolean>;

        onStateChange: (
          listener:
            UpdateStateListener
        ) => () => void;
      };
    };
  }
}

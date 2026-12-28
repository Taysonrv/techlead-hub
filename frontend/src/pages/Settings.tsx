import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  LinearProgress,
  Stack,
  Switch,
  TextField,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Typography,
} from "@mui/material";

import {
  FileUploadOutlined,
  GroupsOutlined,
  HubOutlined,
  QueryStatsOutlined,
  SaveOutlined,
  SettingsOutlined,
  SyncOutlined,
  StorageOutlined,
} from "@mui/icons-material";

import {
  useEffect,
  useCallback,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { ContentState } from "../components/ContentState";
import { ExecutiveSection } from "../components/ExecutiveSection";
import { HubNavigation, type HubNavigationItem } from "../components/HubNavigation";
import { HubUsagePanel } from "../components/HubUsagePanel";
import { EmailRecoveryConfiguration, Import } from "./Import";
import { Users } from "./Users";
import { api, getApiErrorMessage } from "../services/api";
import ImplementationSettings from "./implementation/ImplementationSettings";
import { canConfigureImplementation } from "../utils/routineAccess";
import { useAuth } from "../context/AuthContext";
import { getLocalNotificationPreferences, saveLocalNotificationPreferences, type LocalNotificationPreferences } from "../utils/notificationSound";

type ConfigurationState = {
  databaseConfigured: boolean;
  weatherConfigured?: boolean;
  weatherCredentialSource?: "central" | "environment" | "missing";
  organization: string;
  project: string;
  wiki: string;
  patConfigured: boolean;
  azureCredentialSource?: "central" | "environment" | "missing";
  movideskConfigured: boolean;
  movideskUrl: string;
  runtime?: string;
  teamsWorkflows?: {
    supportTicketsEnabled: boolean;
    supportTicketsWebhookConfigured: boolean;
    taskCreatedEnabled: boolean;
    taskCreatedWebhookConfigured: boolean;
    taskRegistroEnabled: boolean;
    taskRegistroWebhookConfigured: boolean;
    ticketBaseUrlConfigured: boolean;
    ticketBaseUrl: string;
  };
};

type TeamsWorkflowForm = {
  supportTicketsEnabled: boolean;
  supportTicketsWebhookUrl: string;
  taskCreatedEnabled: boolean;
  taskCreatedWebhookUrl: string;
  taskRegistroEnabled: boolean;
  taskRegistroWebhookUrl: string;
  ticketBaseUrl: string;
};

const EMPTY_TEAMS_WORKFLOW_FORM: TeamsWorkflowForm = {
  supportTicketsEnabled: false,
  supportTicketsWebhookUrl: "",
  taskCreatedEnabled: false,
  taskCreatedWebhookUrl: "",
  taskRegistroEnabled: false,
  taskRegistroWebhookUrl: "",
  ticketBaseUrl: "",
};

type ConfigurationForm = {
  weatherApiKey: string;
  databaseUrl: string;
  organization: string;
  project: string;
  wiki: string;
  pat: string;
  movideskToken: string;
  movideskUrl: string;
};

type AzureHistoricalTest = {
  month: string; ok: boolean; checkedAt: string; note: string;
  checks: Array<{ key: string; label: string; status: "ok" | "empty" | "failed" | "skipped"; records?: number; message?: string }>;
  fieldMapping: Record<string, string>;
};

type ActiveSession = { id: number; clientType: string; deviceName: string | null; user: { id: number; name: string; username: string } };
type PermissionUser = { id:number; name:string; username:string; role:"ADMIN"|"COORDENADOR"|"ANALISTA"; permissions?: string[] | null };
const ROUTINE_PERMISSIONS = [
  ["dashboard","Dashboard"],["tickets","Tickets"],["my-operation","Minha Operação"],["known-problems","Problemas Conhecidos"],
  ["attention","Pontos de Atenção"],["data-quality","Pendências"],["clients","Clientes"],["analysts","Analistas"],
  ["simer-map","Mapa SIMER"],["performance","Desempenho"],["reports","Relatórios"],["corrections","Correções"],
  ["evolutions","Evoluções"],["support","Apoios"],["versions","Versões"],["knowledge","Base de Conhecimento"],
  ["services","Serviços SIMER"],["technical-leadership","Central de Liderança"],["coordination","Central da Coordenação"],["imports","Dados e Sincronizações"],
] as const;
const restrictedRoutines = ["coordination", "technical-leadership"];
const defaultAnalystPermissions = ["dashboard", "tickets", "known-problems", "attention", "clients", "reports", "corrections", "evolutions", "support", "versions", "knowledge"];

type SettingsSection = "" | "#integracoes" | "#dados" | "#equipe" | "#uso" | "#implantacao";
const sections: Array<HubNavigationItem<SettingsSection> & { adminOnly?: boolean }> = [
  { value: "", label: "Geral", icon: <SettingsOutlined /> },
  { value: "#integracoes", label: "Integrações", icon: <HubOutlined /> },
  { value: "#implantacao", label: "Central de Implantação", icon: <GroupsOutlined /> },
  { value: "#dados", label: "Sincronizações", icon: <SyncOutlined />, adminOnly: true },
  { value: "#equipe", label: "Equipe e acessos", icon: <GroupsOutlined />, adminOnly: true },
  { value: "#uso", label: "Uso do Hub", icon: <QueryStatsOutlined />, adminOnly: true },
];

const teamsWorkflowFields = [
  {
    enabled: "supportTicketsEnabled", url: "supportTicketsWebhookUrl", configured: "supportTicketsWebhookConfigured",
    title: "Novo ticket da carteira SIMER", group: "Suporte SIMER | Cooperativa", label: "URL do fluxo de tickets",
  },
  {
    enabled: "taskCreatedEnabled", url: "taskCreatedWebhookUrl", configured: "taskCreatedWebhookConfigured",
    title: "Apoio ou correção criada no Azure", group: "Tayson, Renan, Alan, Luiz Antônio e André Dias · com vínculo Movidesk", label: "URL do fluxo de novas tarefas",
  },
  {
    enabled: "taskRegistroEnabled", url: "taskRegistroWebhookUrl", configured: "taskRegistroWebhookConfigured",
    title: "Apoio ou correção retornou para Registro", group: "Grupo N3", label: "URL do fluxo de Registro",
  },
] as const;

const notificationOptions: Array<[keyof LocalNotificationPreferences, string]> = [
  ["sound", "Som das notificações"],
  ["chat", "Chat e menções"],
  ["operation", "Alertas operacionais e problemas conhecidos"],
  ["appVersion", "Novas versões do Hub"],
  ["simerVersion", "Novas versões do SIMER"],
  ["azureCompleted", "Correções, Evoluções e Apoios concluídos"],
  ["azureUpdated", "Alterações em Correções, Evoluções e Apoios"],
];
type CredentialHealth = { status: "readable" | "incompatible" | "unavailable"; keySource: "dedicated" | "legacy-jwt" | "missing"; database: string; message?: string };
type Diagnostics = { status: string; appVersion: string; runtime: string; nodeVersion: string; database: { status: string; latencyMs: number }; sessionPolicy: { exclusiveAcrossPlatforms: boolean; idleTimeoutMinutes: number }; checkedAt: string };
type MovideskPreview = { readOnly: boolean; sampleSize: number; requested: number; validForImport: boolean; requiredFields: string[]; coverage: Record<string, number>; issues: Array<{ row: number; id: unknown; fields: string[] }>; examples: Array<{ id: unknown; subject: unknown; createdDate: unknown; lastUpdate: unknown; status: unknown; ownerTeam: unknown; serviceFirstLevel: unknown; serviceSecondLevel: unknown }> };
type MovideskBaselineStatus = { status: "IDLE" | "RUNNING" | "SUCCESS" | "ERROR"; startedAt: string | null; finishedAt: string | null; completed: boolean; result: { mode: string; pages: number; totalRows: number; created: number; updated: number; ignored: number; errors: number } | null; error: string | null; database: { tickets: number; linkedTasks: number }; lastImport: { status: string; totalRows: number; insertedRows: number; updatedRows: number; skippedRows: number; errorRows: number; message: string | null } | null };
type MovideskCoverage = {
  total: number;
  coverage: Record<string, number>;
  deleted: number;
  withRawData: number;
  enrichment?: {
    actions: number;
    timeAppointments: number;
    ownerHistories: number;
    statusHistories: number;
    ticketsWithActions: number;
    ticketsWithAppointments: number;
    checkpoints: number;
    errors: number;
    pending: number;
    coveragePct: number;
  };
  generatedAt: string;
};
type MovideskEnrichmentResult = {
  tickets: number;
  pendingBeforeRun: number;
  actions: number;
  appointments: number;
  ownerHistories: number;
  statusHistories: number;
  errors: number;
};
type RecentEnrichment = {
  ticketId: number;
  movideskId: number;
  subject: string;
  client: string | null;
  actions: number;
  timeAppointments: number;
  accountedHours: number;
  ownerHistories: number;
  statusHistories: number;
  enrichedAt: string;
  status: "CURRENT" | "STALE" | "ERROR";
  lastError: string | null;
};
type RecentEnrichmentResponse = { items: RecentEnrichment[]; generatedAt: string };
type ClassificationCoverage = {
  scope: { start: string; tickets: number };
  problems: { total: number; classified: number; missing: number; coveragePct: number; distribution: Array<{label:string;total:number}>; unclassifiedCustomFields: Array<{customFieldId:number|null;tickets:number;values:Array<{value:string;total:number}>}> };
  doubts: { total: number; classified: number; missing: number; coveragePct: number; distribution: Array<{label:string;total:number}>; unclassifiedCustomFields: Array<{customFieldId:number|null;tickets:number;values:Array<{value:string;total:number}>}> };
  generatedAt: string;
};


const EMPTY_FORM: ConfigurationForm = {
  weatherApiKey: "",
  databaseUrl: "",
  organization: "",
  project: "",
  wiki: "",
  pat: "",
  movideskToken: "",
  movideskUrl: "https://api.movidesk.com/public/v1",
};

function IntegrationStatus({ configured }: { configured?: boolean }) {
  return <Chip size="small" variant="outlined" color={configured ? "success" : "default"}
    label={configured === undefined ? "Estado indisponível" : configured ? "Configurado" : "Não configurado"} />;
}

export function Settings() {
  const { isAdmin, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const availableSections = sections.filter(item => item.value === "#implantacao" ? canConfigureImplementation(user) : isAdmin || !item.adminOnly);
  const reportMonth = new URLSearchParams(location.search).get("reportMonth");
  const requestedSection = location.hash || (reportMonth ? "#integracoes" : "");
  const section = availableSections.find(item => item.value === requestedSection)?.value ?? "";
  const showPlatform = section === "" || section === "#integracoes";
  const [configuration, setConfiguration] =
    useState<ConfigurationState | null>(null);
  const [form, setForm] =
    useState<ConfigurationForm>(EMPTY_FORM);
  const [teamsWorkflowForm, setTeamsWorkflowForm] = useState<TeamsWorkflowForm>(EMPTY_TEAMS_WORKFLOW_FORM);
  const [savingTeamsWorkflows, setSavingTeamsWorkflows] = useState(false);
  const [loading, setLoading] =
    useState(true);
  const [saving, setSaving] =
    useState(false);
  const [testingAzure, setTestingAzure] = useState(false);
  const [azureHistoricalTest, setAzureHistoricalTest] = useState<AzureHistoricalTest | null>(null);
  const [azureHistoryMonth, setAzureHistoryMonth] = useState(() => {
    if (reportMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(reportMonth)) return reportMonth;
    const parts = new Intl.DateTimeFormat("en", { year: "numeric", month: "2-digit", timeZone: "America/Sao_Paulo" }).formatToParts(new Date());
    return `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}`;
  });
  const [testingMovidesk, setTestingMovidesk] = useState(false);
  const [error, setError] =
    useState<string | null>(null);
  const [success, setSuccess] =
    useState<string | null>(null);
  const [sessions, setSessions] = useState<ActiveSession[] | null>(null);
  const [sessionsUnavailable, setSessionsUnavailable] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null);
  const [credentialHealth, setCredentialHealth] = useState<CredentialHealth | null>(null);
  const [credentialHealthBusy, setCredentialHealthBusy] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState("");
  const [recoveringKey, setRecoveringKey] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [startupEnabled, setStartupEnabled] = useState(false);
  const [startupSaving, setStartupSaving] = useState(false);
  const [permissionUsers,setPermissionUsers]=useState<PermissionUser[]>([]);
  const [permissionUserId,setPermissionUserId]=useState<number | "">("");
  const [permissionSaving,setPermissionSaving]=useState(false);
  const [notificationPreferences,setNotificationPreferences]=useState<LocalNotificationPreferences>(()=>getLocalNotificationPreferences());
  const [movideskPreview, setMovideskPreview] = useState<MovideskPreview | null>(null);
  const [previewingMovidesk, setPreviewingMovidesk] = useState(false);
  const [movideskBaseline, setMovideskBaseline] = useState<MovideskBaselineStatus | null>(null);
  const [movideskCoverage, setMovideskCoverage] = useState<MovideskCoverage | null>(null);
  const [baselineBusy, setBaselineBusy] = useState(false);
  const [enrichmentBusy, setEnrichmentBusy] = useState(false);
  const [causeBackfillBusy, setCauseBackfillBusy] = useState(false);
  const [recentEnrichments, setRecentEnrichments] = useState<RecentEnrichment[]>([]);
  const [classificationCoverage, setClassificationCoverage] = useState<ClassificationCoverage | null>(null);
  const selectedUser = permissionUsers.find(user => user.id === permissionUserId);
  const selectedPermissions = selectedUser?.permissions?.filter(key=>selectedUser.role!=="ANALISTA"||!restrictedRoutines.includes(key)) ?? (selectedUser?.role === "COORDENADOR"
    ? ROUTINE_PERMISSIONS.map(([key]) => key).filter(key => key!=="technical-leadership")
    : defaultAnalystPermissions);

  const implementationProfile = selectedPermissions.find(item => item === "implementation-lead" || item === "implementation-consultant");
  const loadConfiguration = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [configResult, diagnosticsResult] = await Promise.allSettled([
        api.get<ConfigurationState>("/system-settings"),
        api.get<Diagnostics>("/system-settings/diagnostics"),
      ]);
      if (diagnosticsResult.status === "fulfilled") setDiagnostics(diagnosticsResult.value.data);
      if (configResult.status === "rejected") {
        setConfiguration(null);
        throw new Error("Não foi possível carregar as configurações das integrações.");
      }
      const current = configResult.value.data;
      setConfiguration(current);
      setTeamsWorkflowForm((previous) => ({
        ...previous,
        supportTicketsEnabled: current.teamsWorkflows?.supportTicketsEnabled ?? false,
        taskCreatedEnabled: current.teamsWorkflows?.taskCreatedEnabled ?? false,
        taskRegistroEnabled: current.teamsWorkflows?.taskRegistroEnabled ?? false,
        ticketBaseUrl: current.teamsWorkflows?.ticketBaseUrl ?? "",
      }));
      setForm((previous) => ({
        ...previous,
        organization: current.organization ?? "",
        project: current.project ?? "",
        wiki: current.wiki ?? "",
        movideskUrl: current.movideskUrl ?? "https://api.movidesk.com/public/v1",
      }));
      if (diagnosticsResult.status === "rejected") {
        setError("Diagnóstico da plataforma temporariamente indisponível.");
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Não foi possível carregar as configurações.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { setAzureHistoricalTest(null); }, [form.organization, form.project, form.pat, azureHistoryMonth]);

  useEffect(() => {
    if (showPlatform && loading) void loadConfiguration();
  }, [showPlatform, loading, loadConfiguration]);

  useEffect(() => {
    if (!isAdmin || section !== "#equipe") return;
    const controller = new AbortController();
    void api.get<{ users: PermissionUser[] }>("/users", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setPermissionUsers(data.users); })
      .catch(() => { if (!controller.signal.aborted) setPermissionUsers([]); });
    void api.get<{ sessions: ActiveSession[] }>("/sessions", { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setSessions(data.sessions);
        setSessionsUnavailable(false);
      })
      .catch(() => { if (!controller.signal.aborted) setSessionsUnavailable(true); });
    return () => controller.abort();
  }, [isAdmin, section]);

  useEffect(() => {
    if (isAdmin && section === "" && window.techLeadHub?.platform === "win32" && window.techLeadHub.startup) {
      void window.techLeadHub.startup.get().then(state => setStartupEnabled(state.enabled)).catch(() => undefined);
    }
  }, [isAdmin, section]);

  useEffect(() => {
    if (section !== "#integracoes" || !configuration?.movideskConfigured) return;
    void refreshMovideskBaseline();
  }, [section, configuration?.movideskConfigured]);

  useEffect(() => {
    if (section !== "#integracoes" || movideskBaseline?.status !== "RUNNING") return;
    const timer = window.setInterval(() => { void refreshMovideskBaseline(); }, 5000);
    return () => window.clearInterval(timer);
  }, [section, movideskBaseline?.status]);

  async function recoverDesktopKey() {
    if (!isAdmin || !window.techLeadHub?.configuration?.recoverKey || recoveryKey.length < 32) return;
    setRecoveringKey(true);
    setRecoveryMessage(null);
    try {
      const validation = await api.post<{ valid: boolean; candidateVerified: boolean }>("/system-settings/recovery/validate", { candidate: recoveryKey });
      if (!validation.data.valid) {
        setRecoveryMessage("A chave informada não corresponde às configurações recuperáveis deste banco. Nenhuma alteração foi realizada. Confirme se selecionou o .env original usado para salvar as integrações.");
        return;
      }
      const result = await window.techLeadHub.configuration.recoverKey(recoveryKey, !validation.data.candidateVerified);
      setRecoveryMessage(result.saved ? "Chave armazenada com segurança. O Desktop será reiniciado e, se necessário, migrará os registros legados recuperáveis." : "Operação cancelada. Nenhuma chave alterada.");
      if (result.saved) setRecoveryKey("");
    } catch {
      setRecoveryMessage("Falha na validação ou no armazenamento seguro. Nenhuma configuração foi substituída.");
    } finally {
      setRecoveringKey(false);
    }
  }

  async function importRecoveryKey() {
    if (!isAdmin || !window.techLeadHub?.configuration?.importEnv) return;
    setRecoveryMessage(null);
    try {
      const imported = await window.techLeadHub.configuration.importEnv();
      const candidate = imported?.systemConfigKey?.trim() ?? "";
      if (!candidate) {
        setRecoveryMessage("O arquivo selecionado não contém SYSTEM_CONFIG_KEY. Nenhuma configuração foi alterada.");
        return;
      }
      setRecoveryKey(candidate);
      setRecoveryMessage("Chave importada localmente. Clique em Validar e recuperar para confirmar e armazenar neste Desktop.");
    } catch {
      setRecoveryMessage("Não foi possível ler o arquivo .env. Nenhuma configuração foi alterada.");
    }
  }

  async function diagnoseCredentials() {
    setCredentialHealthBusy(true);
    setCredentialHealth(null);
    try {
      const result = await api.get<CredentialHealth>("/system-settings/credentials-health");
      setCredentialHealth(result.data);
    } catch (err: any) {
      const result = err?.response?.data as CredentialHealth | undefined;
      setCredentialHealth(
        result?.status === "incompatible" || result?.status === "unavailable"
          ? result
          : { status: "unavailable", keySource: "missing", database: "unknown", message: "Não foi possível completar o diagnóstico. Confira sua sessão de administrador e a disponibilidade do backend." }
      );
    } finally {
      setCredentialHealthBusy(false);
    }
  }

  async function saveUserPermissions(userId:number, permissions:string[]) {
    try {
      setPermissionSaving(true); setError(null);
      const response=await api.patch<{user:PermissionUser}>(`/users/${userId}/permissions`,{permissions});
      setPermissionUsers(current=>current.map(user=>user.id===userId?{...user,...response.data.user}:user));
      setSuccess("Permissões do usuário atualizadas.");
    } catch { setError("Não foi possível atualizar as permissões do usuário."); }
    finally { setPermissionSaving(false); }
  }
  function changeNotificationPreference(key:keyof LocalNotificationPreferences,enabled:boolean){const next={...notificationPreferences,[key]:enabled};setNotificationPreferences(next);saveLocalNotificationPreferences(next)}
  async function changeStartup(enabled: boolean) {
    if (!window.techLeadHub?.startup) return;
    try { setStartupSaving(true); setError(null); const state=await window.techLeadHub.startup.set(enabled); setStartupEnabled(state.enabled); setSuccess(state.enabled ? "Hub Suporte Simer será iniciado automaticamente com o Windows." : "Inicialização automática com o Windows desativada."); }
    catch { setError("Não foi possível alterar a inicialização com o Windows."); }
    finally { setStartupSaving(false); }
  }

  async function revokeSession(sessionId: number) {
    try {
      await api.delete(`/sessions/${sessionId}`);
      setSessions(current => current?.filter(session => session.id !== sessionId) ?? null);
      setSuccess("Sessão encerrada com sucesso.");
    } catch {
      setError("Não foi possível encerrar a sessão.");
    }
  }

  function updateField(
    field: keyof ConfigurationForm,
    value: string,
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function importEnvironment() {
    try {
      setError(null);
      setSuccess(null);

      if (!window.techLeadHub) {
        throw new Error(
          "A importação está disponível somente no aplicativo instalado.",
        );
      }

      const imported =
        await window.techLeadHub.configuration.importEnv();

      if (!imported) {
        return;
      }

      // A importação apenas prepara a revisão: não grava credenciais nem substitui
      // campos existentes por valores vazios de um .env incompleto.
      const supported = ["databaseUrl", "organization", "project", "wiki", "pat", "movideskToken", "movideskUrl"] as const;
      const recovered = supported.filter((key) => typeof imported[key] === "string" && imported[key].trim().length > 0);
      if (!recovered.length) {
        throw new Error("O arquivo não contém configurações reconhecidas de banco, Azure ou Movidesk.");
      }
      setForm((current) => {
        const next = { ...current };
        for (const key of recovered) next[key] = imported[key] ?? current[key];
        return next;
      });
      setSuccess(
        `Arquivo lido localmente: ${recovered.length} campo(s) reconhecido(s). Revise as credenciais antes de salvar. A importação não altera a configuração até sua confirmação.`,
      );
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : "Não foi possível importar o arquivo.",
      );
    }
  }

  async function testAzureConnection(withHistory = false) {
    try {
      setTestingAzure(true); setError(null); setSuccess(null);
      const response = await api.post<{ azure?: { ok: boolean; organization: string; project: string; history?: AzureHistoricalTest } }>("/system-settings/test", {
        integration: "azure", organization: form.organization, project: form.project, wiki: form.wiki, pat: form.pat,
        ...(withHistory ? { reportMonth: azureHistoryMonth } : {}),
      }, { timeout: 60_000 });
      if (response.data.azure?.ok !== true) throw new Error("O Azure não confirmou uma conexão válida.");
      if (withHistory) {
        if (!response.data.azure.history) throw new Error("A API não retornou os testes de acesso histórico. Atualize o backend.");
        setAzureHistoricalTest(response.data.azure.history);
        if (!response.data.azure.history.ok) {
          setError("A conexão atual responde, mas existem pendências nas APIs históricas do mês. Confira os testes abaixo.");
          return;
        }
      }
      setSuccess(`Azure DevOps validado · ${response.data.azure.organization} / ${response.data.azure.project}.${withHistory ? " Testes históricos concluídos; a homologação depende da apuração completa." : ""} Nenhuma credencial foi alterada.`);
    } catch (testError: any) {
      if (withHistory) setAzureHistoricalTest(null);
      setError(testError?.response?.data?.message ?? (testError instanceof Error ? testError.message : "Não foi possível validar o Azure DevOps."));
    } finally { setTestingAzure(false); }
  }

  async function testMovideskConnection() {
    try {
      setTestingMovidesk(true); setError(null); setSuccess(null);
      const response = await api.post<{ movidesk?: { ok: boolean; authentication: string } }>("/system-settings/test", {
        movideskToken: form.movideskToken, movideskUrl: form.movideskUrl,
      });
      setSuccess(`Movidesk validado com sucesso${response.data.movidesk?.authentication ? ` · autenticação ${response.data.movidesk.authentication}` : ""}. Nenhuma credencial foi alterada.`);
    } catch (testError: any) {
      setError(testError?.response?.data?.message ?? "Não foi possível validar o Movidesk.");
    } finally { setTestingMovidesk(false); }
  }

  async function saveAndTestMovidesk() {
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const token = form.movideskToken.trim();
      if (!configuration?.movideskConfigured && !token) {
        throw new Error("Informe o token Movidesk antes de salvar e testar.");
      }

      const saved = await api.put<ConfigurationState & { restartRequired: boolean }>(
        "/system-settings",
        {
          movideskToken: token,
          movideskUrl: form.movideskUrl,
        },
      );
      setConfiguration((current) => ({ ...(current ?? saved.data), ...saved.data }));
      setForm((current) => ({ ...current, movideskToken: "" }));

      const response = await api.get<{ ok: boolean }>("/movidesk/test");
      if (!response.data.ok) throw new Error("O Movidesk não confirmou a conexão.");

      setSuccess("Credencial Movidesk salva e conexão validada com sucesso.");
    } catch (testError: any) {
      setError(
        testError?.response?.data?.message ??
          (testError instanceof Error ? testError.message : "Não foi possível salvar e validar o Movidesk."),
      );
    } finally {
      setSaving(false);
    }
  }

  async function previewMovidesk() {
    try {
      setPreviewingMovidesk(true);
      setError(null);
      setSuccess(null);
      const response = await api.get<MovideskPreview>("/movidesk/preview?limit=25", { timeout: 120_000 });
      setMovideskPreview(response.data);
      setSuccess(
        response.data.validForImport
          ? `Amostra Movidesk validada: ${response.data.sampleSize} ticket(s), sem incompatibilidades obrigatórias.`
          : `Amostra analisada com ${response.data.issues.length} incompatibilidade(s). Revise antes da carga FULL.`,
      );
    } catch (previewError: any) {
      setMovideskPreview(null);
      setError(previewError?.response?.data?.message ?? (previewError instanceof Error ? previewError.message : "Não foi possível validar a amostra Movidesk."));
    } finally {
      setPreviewingMovidesk(false);
    }
  }

  async function refreshMovideskBaseline() {
    try {
      const response = await api.get<MovideskBaselineStatus>("/movidesk/baseline/status", { timeout: 30_000 });
      setMovideskBaseline(response.data);
      if (response.data.completed) {
        const coverage = await api.get<MovideskCoverage>("/movidesk/coverage", { timeout: 60_000 });
        setMovideskCoverage(coverage.data);
        const [recent, classifications] = await Promise.all([
          api.get<RecentEnrichmentResponse>("/movidesk/enrichment/recent?limit=10", { timeout: 30_000 }),
          api.get<ClassificationCoverage>("/movidesk/classifications/coverage", { timeout: 60_000 }),
        ]);
        setRecentEnrichments(recent.data.items);
        setClassificationCoverage(classifications.data);
      }
      return response.data;
    } catch (statusError: any) {
      setError(statusError?.response?.data?.message ?? "Não foi possível consultar o baseline Movidesk.");
      return null;
    }
  }

  async function startMovideskBaseline() {
    try {
      setBaselineBusy(true); setError(null); setSuccess(null);
      const response = await api.post<{ accepted: boolean; reason?: string; state: MovideskBaselineStatus }>("/movidesk/baseline/start", {}, { timeout: 30_000 });
      setMovideskBaseline(response.data.state);
      setSuccess(response.data.accepted ? "Carga FULL iniciada em segundo plano. O progresso será atualizado automaticamente." : response.data.reason === "COMPLETED" ? "O baseline Movidesk já foi concluído." : "A carga FULL já está em execução.");
    } catch (baselineError: any) {
      setError(baselineError?.response?.data?.message ?? "Não foi possível iniciar a carga FULL.");
    } finally { setBaselineBusy(false); }
  }

  async function backfillMovideskCauses() {
    try {
      setCauseBackfillBusy(true);
      setError(null);
      setSuccess(null);
      const response = await api.post<{ scanned: number; updated: number; causesUpdated: number; reasonsUpdated: number; remoteScanned: number; remoteUpdated: number }>("/movidesk/causes/backfill", {}, { timeout: 180_000 });
      const classifications = await api.get<ClassificationCoverage>("/movidesk/classifications/coverage", { timeout: 60_000 });
      setClassificationCoverage(classifications.data);
      setSuccess(`Classificações atualizadas: ${response.data.remoteUpdated} ticket(s) relidos do Movidesk recente; ${response.data.causesUpdated} causa(s) e ${response.data.reasonsUpdated} motivo(s) consolidados localmente. ${response.data.scanned} candidato(s) 2026+ analisados.`);
    } catch (backfillError: any) {
      setError(backfillError?.response?.data?.message ?? "Não foi possível consolidar as causas e motivos dos tickets.");
    } finally {
      setCauseBackfillBusy(false);
    }
  }

  async function syncMovideskEnrichment() {
    try {
      setEnrichmentBusy(true);
      setError(null);
      setSuccess(null);
      const response = await api.post<MovideskEnrichmentResult>("/movidesk/enrichment/sync", { limit: 5 }, { timeout: 120_000 });
      const coverage = await api.get<MovideskCoverage>("/movidesk/coverage", { timeout: 60_000 });
      setMovideskCoverage(coverage.data);
      const recent = await api.get<RecentEnrichmentResponse>("/movidesk/enrichment/recent?limit=10", { timeout: 30_000 });
      setRecentEnrichments(recent.data.items);
      setSuccess(
        `Enriquecimento concluído: ${response.data.tickets} ticket(s), ${response.data.appointments} apontamento(s), ${response.data.ownerHistories} histórico(s) de responsável e ${response.data.statusHistories} histórico(s) de status.`,
      );
    } catch (syncError: any) {
      setError(syncError?.response?.data?.message ?? "Não foi possível executar o enriquecimento Movidesk.");
    } finally {
      setEnrichmentBusy(false);
    }
  }

  async function saveConfiguration() {
    if (!isAdmin) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const response = await api.put<ConfigurationState & { restartRequired: boolean }>(
        "/system-settings",
        {
          weatherApiKey: form.weatherApiKey,
          organization: form.organization,
          project: form.project,
          wiki: form.wiki,
          pat: form.pat,
          movideskToken: form.movideskToken,
          movideskUrl: form.movideskUrl,
        },
      );

      let result = response.data;
      if (form.databaseUrl && window.techLeadHub) {
        result = {
          ...result,
          ...(await window.techLeadHub.configuration.save(form)),
        };
      }

      setConfiguration(result);
      setForm(current => ({ ...current, organization: result.organization, project: result.project, wiki: result.wiki, weatherApiKey: "", pat: "", movideskToken: "", movideskUrl: result.movideskUrl }));

      setSuccess(
        result.restartRequired
          ? "Configurações centralizadas com sucesso. Reinicie o serviço para que todos os processos apliquem as novas integrações."
          : "Configurações centralizadas com sucesso.",
      );
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, "Não foi possível salvar as configurações."));
    } finally {
      setSaving(false);
    }
  }

  async function saveTeamsWorkflows() {
    if (!isAdmin) return;
    try {
      setSavingTeamsWorkflows(true);
      setError(null);
      setSuccess(null);
      const response = await api.put<ConfigurationState>("/system-settings/teams-workflows", {
        supportTicketsEnabled: teamsWorkflowForm.supportTicketsEnabled,
        ...(teamsWorkflowForm.supportTicketsWebhookUrl.trim() ? { supportTicketsWebhookUrl: teamsWorkflowForm.supportTicketsWebhookUrl.trim() } : {}),
        taskCreatedEnabled: teamsWorkflowForm.taskCreatedEnabled,
        ...(teamsWorkflowForm.taskCreatedWebhookUrl.trim() ? { taskCreatedWebhookUrl: teamsWorkflowForm.taskCreatedWebhookUrl.trim() } : {}),
        taskRegistroEnabled: teamsWorkflowForm.taskRegistroEnabled,
        ...(teamsWorkflowForm.taskRegistroWebhookUrl.trim() ? { taskRegistroWebhookUrl: teamsWorkflowForm.taskRegistroWebhookUrl.trim() } : {}),
        ticketBaseUrl: teamsWorkflowForm.ticketBaseUrl.trim(),
      });
      setConfiguration(response.data);
      setTeamsWorkflowForm((current) => ({ ...current, supportTicketsWebhookUrl: "", taskCreatedWebhookUrl: "", taskRegistroWebhookUrl: "", ticketBaseUrl: response.data.teamsWorkflows?.ticketBaseUrl ?? current.ticketBaseUrl }));
      setSuccess("Fluxos do Teams atualizados. As alterações são aplicadas sem reiniciar o Hub.");
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, "Não foi possível salvar os fluxos do Teams."));
    } finally {
      setSavingTeamsWorkflows(false);
    }
  }

  function openSection(hash: SettingsSection) {
    const search = new URLSearchParams(location.search);
    if (!hash) search.delete("reportMonth");
    void navigate({ pathname: location.pathname, search: search.toString(), hash }, { replace: true });
  }

  return (
    <Box>
      <PageHeader eyebrow="Administração" title="Configurações"
        description={section === "#implantacao" ? "Defina os alertas, os critérios de acompanhamento e as equipes da carteira SIMER." : isAdmin ? "Preferências do dispositivo, integrações e administração da equipe." : "Gerencie suas notificações e consulte a situação das integrações."} />
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <HubNavigation<SettingsSection> value={section} items={availableSections} onChange={openSection}
          ariaLabel="Seções de configurações" />
      </Box>
      <TextField id="settings-section" select fullWidth size="small" label="Seção" value={section}
        slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
        sx={{ display: { md: "none" }, mb: 1.5, "& .MuiInputBase-root": { bgcolor: "background.paper" } }}
        onChange={event => openSection(event.target.value as SettingsSection)}>
        {availableSections.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
      </TextField>

      {section === "#uso" && isAdmin && <HubUsagePanel />}
      {section === "#dados" && isAdmin && <Import embedded />}
      {section === "#implantacao" && <ImplementationSettings key={user?.id} />}
      {section !== "#implantacao" && section !== "#uso" && section !== "#dados" && <Stack spacing={2}>
        {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
        {success && <Alert severity="success" onClose={() => setSuccess(null)}>{success}</Alert>}

        {section === "#equipe" && isAdmin && <>
          <Users embedded />
          <ExecutiveSection title="Permissões por usuário" appearance="neutral">
            <FormControl fullWidth size="small" sx={{ maxWidth: 500 }}>
              <InputLabel shrink id="settings-permission-user-label">Usuário</InputLabel>
              <Select labelId="settings-permission-user-label" inputProps={{ id: "settings-permission-user" }}
                label="Usuário" value={permissionUserId} onChange={event => setPermissionUserId(event.target.value)}
                displayEmpty>
                <MenuItem value="">Selecione um usuário</MenuItem>
                {permissionUsers.map(user => <MenuItem key={user.id} value={user.id}>{user.name} · {user.username}</MenuItem>)}
              </Select>
            </FormControl>
            {selectedUser?.role === "ADMIN" && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Administradores possuem acesso a todas as rotinas.
            </Typography>}
            {selectedUser && selectedUser.role !== "ADMIN" && <Stack spacing={1.25} sx={{ mt: 1.5 }}>
              <Typography variant="body2" color="text.secondary">Todos os perfis incluem chat, calendário, notificações, conhecimento, perfil e atualização do aplicativo.</Typography>
              {selectedUser.role === "COORDENADOR" && !implementationProfile &&
                <Typography variant="body2" color="text.secondary">O coordenador pode consultar e configurar a Central de Implantação sem trocar de área.</Typography>}
              <TextField label="Área de trabalho" select size="small" disabled={permissionSaving}
                value={implementationProfile || "standard"} onChange={event => {
                  const area = event.target.value;
                  if (window.confirm("Trocar de área substitui as permissões individuais. Ao retornar ao Suporte, libere as rotinas desejadas. Continuar?")) {
                    void saveUserPermissions(selectedUser.id, area === "standard" ? [] : [area]);
                  }
                }}>
                <MenuItem value="standard">Suporte · rotinas individuais</MenuItem>
                <MenuItem value="implementation-lead">Implantação · liderança de toda a carteira SIMER</MenuItem>
                <MenuItem value="implementation-consultant">Implantação · consultor dos projetos vinculados</MenuItem>
              </TextField>
              {implementationProfile ? <Stack>
                <Typography variant="body2">A Central de Implantação será aberta ao entrar. Vincule os consultores nos projetos da Central. O acesso ao chat é mantido.</Typography>
                {[[ "implementation-production", implementationProfile === "implementation-lead" ? "Consultar a carteira SIMER em produção" : "Permitir consulta após a virada nos projetos vinculados" ]].map(([key, label]) =>
                  <FormControlLabel key={key} label={label} control={<Switch checked={selectedPermissions.includes(key)} disabled={permissionSaving}
                    onChange={(_, enabled) => void saveUserPermissions(selectedUser.id, enabled ? [...selectedPermissions, key] : selectedPermissions.filter(v => v !== key))} />} />)}
              </Stack> :
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: .75 }}>
                {ROUTINE_PERMISSIONS.filter(([key])=>key!=="knowledge" && (selectedUser.role==="COORDENADOR" || !restrictedRoutines.includes(key))).map(([key, label]) => <Box key={key} sx={{ p: .5, px: 1, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                  <FormControlLabel labelPlacement="start" sx={{ m: 0, width: "100%", justifyContent: "space-between", gap: 1 }}
                    label={<Box>
                      <Typography variant="body2">{label}</Typography>
                      {restrictedRoutines.includes(key) && <Typography variant="caption" color="text.secondary">Liberação individual</Typography>}
                    </Box>}
                    control={<Switch size="small" disabled={permissionSaving} checked={selectedPermissions.includes(key)}
                      onChange={(_, enabled) => void saveUserPermissions(selectedUser.id, enabled
                        ? [...selectedPermissions, key] : selectedPermissions.filter(item => item !== key))} />} />
                </Box>)}
              </Box>}
            </Stack>}
          </ExecutiveSection>
          <ExecutiveSection title="Sessões autenticadas" subtitle="Encerre o acesso de um dispositivo quando necessário." appearance="neutral">
            {sessionsUnavailable ? <Alert severity="warning">Não foi possível consultar as sessões.</Alert>
              : !sessions ? <ContentState kind="loading" title="Consultando sessões" minHeight={110} />
              : !sessions.length ? <Typography variant="body2" color="text.secondary">Nenhuma sessão listada.</Typography>
              : <Stack divider={<Divider />} spacing={1}>
                {sessions.map(session => <Stack key={session.id} direction="row" spacing={1.25}
                  sx={{ alignItems: "center", justifyContent: "space-between", minWidth: 0 }}>
                  <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                    <Typography variant="body2" sx={{ fontWeight: 750 }}>{session.user.name}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {session.clientType === "DESKTOP" ? "Desktop" : "Web"} · {session.deviceName || session.user.username}
                    </Typography>
                  </Box>
                  <Button size="small" color="error" onClick={() => void revokeSession(session.id)}>Encerrar</Button>
                </Stack>)}
              </Stack>}
          </ExecutiveSection>
        </>}

        {section === "" && <>
          <ExecutiveSection title="Notificações neste dispositivo" appearance="neutral"
            subtitle="Para preferências da conta, abra o sino de notificações.">
            <Box sx={{ display: "grid", gap: .5, columnGap: 3, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
              {notificationOptions.map(([key, label]) => <FormControlLabel key={key} label={label} labelPlacement="start"
                sx={{ mx: 0, py: .35, justifyContent: "space-between", gap: 1 }}
                control={<Switch size="small" checked={notificationPreferences[key]}
                  onChange={(_, enabled) => changeNotificationPreference(key, enabled)} />} />)}
            </Box>
          </ExecutiveSection>
          {isAdmin && window.techLeadHub?.platform === "win32" && window.techLeadHub.startup && (
            <ExecutiveSection title="Inicialização com o Windows" appearance="neutral">
              <FormControlLabel label="Abrir o Hub ao entrar no Windows"
                control={<Switch checked={startupEnabled} disabled={startupSaving}
                  onChange={(_, enabled) => void changeStartup(enabled)} />} />
            </ExecutiveSection>
          )}
          {loading ? <ContentState kind="loading" title="Carregando diagnóstico" minHeight={160} /> : (
            <ExecutiveSection title="Estado da plataforma" appearance="neutral"
              action={isAdmin ? <Button size="small" variant="outlined" disabled={credentialHealthBusy}
                startIcon={credentialHealthBusy ? <CircularProgress size={15} /> : <StorageOutlined />}
                onClick={() => void diagnoseCredentials()}>{credentialHealthBusy ? "Verificando..." : "Verificar credenciais"}</Button> : undefined}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" }, gap: 1.25 }}>
                {[
                  ["Versão", diagnostics?.appVersion],
                  ["Ambiente", diagnostics?.runtime],
                  ["Banco", diagnostics?.database?.status],
                  ["Latência do banco", diagnostics?.database?.latencyMs == null ? null : `${diagnostics.database.latencyMs} ms`],
                ].map(([label, value]) => <Box key={label}>
                  <Typography variant="caption" color="text.secondary">{label}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 750, overflowWrap: "anywhere" }}>{value ?? "—"}</Typography>
                </Box>)}
              </Box>
              {credentialHealth && <Alert severity={credentialHealth.status === "readable" ? "success" : credentialHealth.status === "incompatible" ? "warning" : "error"} sx={{ mt: 1.5 }}>
                {credentialHealth.status === "readable" ? "Credenciais legíveis nesta instância."
                  : credentialHealth.status === "incompatible" ? "Chave incompatível com os registros salvos." : "Diagnóstico indisponível."}
                {credentialHealth.message && <Typography variant="body2">{credentialHealth.message}</Typography>}
                <Typography variant="caption">
                  Origem da chave · {credentialHealth.keySource === "dedicated" ? "SYSTEM_CONFIG_KEY" : credentialHealth.keySource === "legacy-jwt" ? "JWT_SECRET legado" : "Não identificada"}
                </Typography>
              </Alert>}
              {isAdmin && window.techLeadHub?.configuration?.recoverKey && (
                <Box component="details" sx={{ mt: 1.5, "& summary": { cursor: "pointer", fontWeight: 750 } }}>
                  <Typography component="summary" variant="body2">Recuperar credenciais neste computador</Typography>
                  <Stack spacing={1.25} sx={{ mt: 1.25 }}>
                    <Typography variant="body2" color="text.secondary">Use a SYSTEM_CONFIG_KEY original da instalação. A chave será validada com os registros do banco.</Typography>
                    <TextField size="small" type="password" fullWidth autoComplete="off" label="SYSTEM_CONFIG_KEY original"
                      value={recoveryKey} onChange={event => setRecoveryKey(event.target.value)} />
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                      <Button variant="outlined" startIcon={<FileUploadOutlined />} onClick={() => void importRecoveryKey()} disabled={recoveringKey}>
                        Importar chave do .env
                      </Button>
                      <Button variant="contained" disabled={recoveringKey || recoveryKey.length < 32} onClick={() => void recoverDesktopKey()}>
                        {recoveringKey ? "Validando..." : "Validar e recuperar"}
                      </Button>
                    </Stack>
                    {recoveryMessage && <Alert severity="info">{recoveryMessage}</Alert>}
                  </Stack>
                </Box>
              )}
            </ExecutiveSection>
          )}
        </>}

        {section === "#integracoes" && <>
          {!isAdmin && <Alert severity="info" variant="outlined">A configuração das integrações é feita por administradores.</Alert>}
          {loading ? <ContentState kind="loading" title="Carregando integrações" minHeight={200} /> : <Stack spacing={2}>
            {window.techLeadHub && configuration?.runtime !== "web" && (
              <ExecutiveSection title="Banco de dados do Desktop" appearance="neutral"
                action={<IntegrationStatus configured={configuration?.databaseConfigured} />}>
                <TextField fullWidth type="password" label="Nova DATABASE_URL" value={form.databaseUrl}
                  onChange={event => updateField("databaseUrl", event.target.value)} disabled={!isAdmin} autoComplete="new-password"
                  helperText="Preencha para trocar a conexão neste computador." />
              </ExecutiveSection>
            )}

            <ExecutiveSection title="Previsão do tempo" appearance="neutral"
              subtitle="A chave é compartilhada. A cidade é escolhida por usuário no calendário."
              action={<IntegrationStatus configured={configuration?.weatherConfigured} />}>
              <TextField fullWidth type="password" label="Nova chave WeatherAPI" value={form.weatherApiKey} disabled={!isAdmin}
                onChange={event => updateField("weatherApiKey", event.target.value)} autoComplete="new-password"
                helperText={configuration?.weatherCredentialSource === "environment" ? "A chave atual vem do ambiente do backend." : undefined} />
            </ExecutiveSection>

            <ExecutiveSection title="Azure DevOps" appearance="neutral" subtitle="Correções, Evoluções e Apoios"
              action={<IntegrationStatus configured={configuration?.patConfigured} />}>
              <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
                <TextField label="Organização" value={form.organization} disabled={!isAdmin}
                  onChange={event => updateField("organization", event.target.value)} />
                <TextField label="Projeto" value={form.project} disabled={!isAdmin}
                  onChange={event => updateField("project", event.target.value)} />
                <TextField label="Wiki" value={form.wiki} disabled={!isAdmin}
                  onChange={event => updateField("wiki", event.target.value)} />
                <TextField type="password" label="Novo PAT" value={form.pat} disabled={!isAdmin} autoComplete="new-password"
                  onChange={event => updateField("pat", event.target.value)}
                  helperText={configuration?.azureCredentialSource === "environment" ? "O PAT atual vem do ambiente do backend." : undefined} />
              </Box>
              {isAdmin && <>
                <Stack direction="row" sx={{ mt: 1.5, justifyContent: "flex-end" }}>
                  <Button variant="outlined" disabled={saving || testingAzure || (!configuration?.patConfigured && !form.pat.trim())}
                    onClick={() => void testAzureConnection()}>
                    {testingAzure ? "Testando..." : form.pat.trim() ? "Testar novo PAT" : "Testar conexão"}
                  </Button>
                </Stack>
                <Box component="details" open={Boolean(reportMonth || azureHistoricalTest) || undefined}
                  sx={{ mt: 1.5, "& summary": { cursor: "pointer", fontWeight: 750 } }}>
                  <Typography component="summary" variant="body2">Validar histórico do mês</Typography>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ mt: 1.25, alignItems: { sm: "center" } }}>
                    <TextField label="Mês do relatório" type="month" value={azureHistoryMonth} onChange={event => setAzureHistoryMonth(event.target.value)}
                      slotProps={{ inputLabel: { shrink: true } }} />
                    <Button variant="outlined" disabled={saving || testingAzure || !azureHistoryMonth || (!configuration?.patConfigured && !form.pat.trim())}
                      onClick={() => void testAzureConnection(true)}>{testingAzure ? "Testando..." : "Testar histórico"}</Button>
                  </Stack>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .75 }}>
                    Verifica o acesso aos campos e revisões usados no relatório por meio de uma amostra.
                  </Typography>
                  {azureHistoricalTest && <Stack spacing={1} sx={{ mt: 1.25 }}>
                    <Alert severity={azureHistoricalTest.ok ? "info" : "warning"}>{azureHistoricalTest.note}</Alert>
                    {azureHistoricalTest.checks.map(check => <Box key={check.key} sx={{ py: .75, borderBottom: "1px solid", borderColor: "divider" }}>
                      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                        <Typography variant="body2" sx={{ fontWeight: 750 }}>{check.label}</Typography>
                        <Chip size="small" color={check.status === "failed" ? "warning" : check.status === "ok" ? "success" : "default"}
                          label={{ ok: "Respondeu", empty: "Amostra vazia", failed: "Falhou", skipped: "Não testado" }[check.status]} />
                      </Stack>
                      {check.message && <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{check.message}</Typography>}
                    </Box>)}
                  </Stack>}
                </Box>
              </>}
            </ExecutiveSection>

            <ExecutiveSection title="Fluxos do Teams" appearance="neutral">
              <TextField fullWidth disabled={!isAdmin} label="URL base do Movidesk" value={teamsWorkflowForm.ticketBaseUrl}
                onChange={event => setTeamsWorkflowForm(current => ({ ...current, ticketBaseUrl: event.target.value }))}
                placeholder="https://suporte.aliare.co" helperText="Usada nos links de atendimento dos cards enviados ao Teams." />
              <Stack spacing={1.5} divider={<Divider />} sx={{ mt: 1.5 }}>
                {teamsWorkflowFields.map(workflow => <Box key={workflow.enabled} sx={{
                  display: "grid", gap: 1.25, alignItems: "center",
                  gridTemplateColumns: { xs: "1fr", md: "minmax(0, .9fr) minmax(0, 1.1fr)" },
                }}>
                  <FormControlLabel sx={{ m: 0 }} label={<Box>
                    <Typography variant="body2" sx={{ fontWeight: 750 }}>{workflow.title}</Typography>
                    <Typography variant="caption" color="text.secondary">{workflow.group}</Typography>
                  </Box>}
                    control={<Switch disabled={!isAdmin} checked={teamsWorkflowForm[workflow.enabled]}
                      onChange={event => setTeamsWorkflowForm(current => ({ ...current, [workflow.enabled]: event.target.checked }))} />} />
                  <TextField disabled={!isAdmin} type="password" autoComplete="new-password" label={workflow.label}
                    value={teamsWorkflowForm[workflow.url]}
                    onChange={event => setTeamsWorkflowForm(current => ({ ...current, [workflow.url]: event.target.value }))}
                    placeholder={configuration?.teamsWorkflows?.[workflow.configured] ? "Configurada" : "Informe a URL HTTPS"} />
                </Box>)}
              </Stack>
              {isAdmin && <Stack direction="row" sx={{ mt: 1.75, justifyContent: "flex-end" }}>
                <Button variant="outlined" disabled={savingTeamsWorkflows} onClick={() => void saveTeamsWorkflows()}>
                  {savingTeamsWorkflows ? "Salvando..." : "Salvar fluxos do Teams"}
                </Button>
              </Stack>}
            </ExecutiveSection>

            <ExecutiveSection title="Movidesk" subtitle="Atendimentos e dados de suporte" appearance="neutral"
              action={<IntegrationStatus configured={configuration?.movideskConfigured} />}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
                <TextField label="Endpoint da API" value={form.movideskUrl} disabled={!isAdmin} onChange={(event) => updateField("movideskUrl", event.target.value)} />
                <TextField type="password" label="Novo token Movidesk" value={form.movideskToken} disabled={!isAdmin}
                  onChange={event => updateField("movideskToken", event.target.value)} autoComplete="new-password" />
              </Box>
              {isAdmin && <Stack direction="row" spacing={1} sx={{ mt: 2, justifyContent: "flex-end", flexWrap: "wrap" }}>
                <Button variant="outlined" disabled={saving || testingMovidesk || (!configuration?.movideskConfigured && !form.movideskToken.trim())} onClick={() => void testMovideskConnection()}>{testingMovidesk ? "Testando..." : form.movideskToken.trim() ? "Testar novo token" : "Testar conexão atual"}</Button>
                <Button variant="outlined" disabled={saving || previewingMovidesk || !configuration?.movideskConfigured || Boolean(form.movideskToken.trim())} onClick={() => void previewMovidesk()}>{previewingMovidesk ? "Validando amostra..." : "Validar amostra"}</Button>
                <Button variant="outlined" disabled={saving || testingMovidesk || previewingMovidesk || !form.movideskToken.trim()} onClick={() => void saveAndTestMovidesk()}>{saving ? "Validando e salvando..." : "Substituir token"}</Button>
              </Stack>}
              <Box component="details" open={Boolean(movideskPreview || movideskBaseline?.status === "RUNNING") || undefined}
                sx={{ mt: 1.5, "& summary": { cursor: "pointer", fontWeight: 750 } }}>
                <Typography component="summary" variant="body2">Carga e cobertura dos dados</Typography>
                <Box sx={{ mt: 1.25, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
                    <Box>
                      <Typography sx={{ fontWeight: 800 }}>Carga inicial</Typography>
                      <Typography variant="body2" color="text.secondary">{movideskBaseline?.completed ? `Concluída · ${movideskBaseline.database.tickets} tickets na base` : movideskBaseline?.status === "RUNNING" ? "Em processamento." : "Aguardando a primeira carga completa."}</Typography>
                    </Box>
                    {isAdmin && !movideskBaseline?.completed && <Button variant="outlined" disabled={baselineBusy || movideskBaseline?.status === "RUNNING" || !movideskPreview?.validForImport} onClick={() => void startMovideskBaseline()}>Iniciar carga completa</Button>}
                  </Stack>
                  {movideskBaseline?.result && <Typography variant="body2" sx={{ mt: 1 }}>Páginas: <b>{movideskBaseline.result.pages}</b> · Lidos: <b>{movideskBaseline.result.totalRows}</b> · Novos: <b>{movideskBaseline.result.created}</b> · Atualizados: <b>{movideskBaseline.result.updated}</b> · Erros: <b>{movideskBaseline.result.errors}</b></Typography>}
                  {!movideskPreview?.validForImport && !movideskBaseline?.completed && <Typography variant="caption" color="text.secondary">Valide a amostra da API para liberar a carga.</Typography>}
                  {movideskBaseline?.error && <Alert severity="error" sx={{ mt: 1 }}>{movideskBaseline.error}</Alert>}
                  {movideskCoverage && <Box sx={{ mt: 1.5 }}>
                    <Typography variant="body2" sx={{ fontWeight: 800 }}>Cobertura pós-carga · payload bruto {movideskCoverage.withRawData}/{movideskCoverage.total}</Typography>
                    <Box sx={{ mt: 1, display: "grid", gridTemplateColumns: { xs: "repeat(2,1fr)", md: "repeat(4,1fr)" }, gap: 1 }}>
                      {Object.entries(movideskCoverage.coverage).map(([field,count]) => <Box key={field}><Typography variant="caption" color="text.secondary">{field}</Typography><Typography variant="body2" sx={{ fontWeight: 750 }}>{count}/{movideskCoverage.total}</Typography></Box>)}
                    </Box>
                    {movideskCoverage.enrichment && <Box sx={{ mt: 2, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                      <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
                        <Box>
                          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                            <Typography variant="body2" sx={{ fontWeight: 850 }}>Enriquecimento operacional</Typography>
                            <Chip size="small" color={movideskCoverage.enrichment.errors ? "warning" : movideskCoverage.enrichment.coveragePct >= 90 ? "success" : "default"} label={`${movideskCoverage.enrichment.coveragePct}% coberto`} />
                          </Stack>
                          <Typography variant="caption" color="text.secondary">
                            {movideskCoverage.enrichment.pending} pendente(s) · {movideskCoverage.enrichment.errors} com erro · scheduler incremental em lotes controlados
                          </Typography>
                        </Box>
                        {isAdmin && <Button size="small" variant="outlined" disabled={enrichmentBusy || !movideskBaseline?.completed} onClick={() => void syncMovideskEnrichment()}>
                          {enrichmentBusy ? "Enriquecendo..." : "Processar próximo lote"}
                        </Button>}
                        {isAdmin && <Button size="small" variant="text" disabled={causeBackfillBusy || !movideskBaseline?.completed} onClick={() => void backfillMovideskCauses()}>
                          {causeBackfillBusy ? "Consolidando causas..." : "Consolidar causas e motivos 2026+"}
                        </Button>}
                      </Stack>
                      <Box sx={{ mt: 1.25, display: "grid", gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" }, gap: 1 }}>
                        {[
                          ["Ações", movideskCoverage.enrichment.actions],
                          ["Apontamentos", movideskCoverage.enrichment.timeAppointments],
                          ["Hist. responsável", movideskCoverage.enrichment.ownerHistories],
                          ["Hist. status", movideskCoverage.enrichment.statusHistories],
                        ].map(([label,value]) => <Box key={String(label)}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="body2" sx={{ fontWeight: 800 }}>{value}</Typography></Box>)}
                      </Box>
                      {classificationCoverage && <Box sx={{ mt: 2, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                        <Typography variant="body2" sx={{fontWeight:850,mb:1}}>Cobertura de Categoria → Causa/Motivo</Typography>
                        <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",md:"1fr 1fr"},gap:1}}>
                          {[
                            ["Problema / Causa", classificationCoverage.problems],
                            ["Dúvida / Motivo", classificationCoverage.doubts],
                          ].map(([label, raw]) => {
                            const item = raw as ClassificationCoverage["problems"];
                            return <Box key={String(label)} sx={{p:1.25,border:"1px solid",borderColor:"divider",borderRadius:1.25}}>
                              <Stack direction="row" spacing={1} sx={{justifyContent:"space-between",alignItems:"center"}}>
                                <Typography variant="body2" sx={{fontWeight:800}}>{String(label)}</Typography>
                                <Chip size="small" color={item.coveragePct >= 90 ? "success" : item.coveragePct >= 60 ? "warning" : "default"} label={`${item.coveragePct}%`} />
                              </Stack>
                              <Typography variant="caption" color="text.secondary">{item.classified} classificado(s) · {item.missing} sem classificação · {item.total} total</Typography>
                              <LinearProgress variant="determinate" value={Math.max(0, Math.min(100, item.coveragePct))} sx={{mt:1,height:6,borderRadius:4}} />
                              {item.distribution.length > 0 && <Typography variant="caption" sx={{display:"block",mt:1}}>{item.distribution.slice(0,6).map(v=>`${v.label}: ${v.total}`).join(" · ")}</Typography>}
                              {item.unclassifiedCustomFields.length > 0 && <Typography variant="caption" color="text.secondary" sx={{display:"block",mt:.75}}>Campos candidatos sem classificação: {item.unclassifiedCustomFields.slice(0,4).map(v=>`#${v.customFieldId ?? "?"} (${v.tickets})`).join(" · ")}</Typography>}
                            </Box>;
                          })}
                        </Box>
                      </Box>}
                      {recentEnrichments.length > 0 && <Box sx={{ mt: 2 }}>
                        <Typography variant="body2" sx={{ fontWeight: 850, mb: 1 }}>Últimos tickets enriquecidos</Typography>
                        <Stack spacing={0.75}>
                          {recentEnrichments.map((item) => <Box key={item.ticketId} sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", xl: "75px minmax(0, 2fr) repeat(5, minmax(0, 1fr)) minmax(0, 1.5fr)" }, gap: 1, alignItems: "center", p: 1, border: "1px solid", borderColor: "divider", borderRadius: 1.25 }}>
                            <Typography variant="body2" sx={{ fontWeight: 850 }}>#{item.movideskId}</Typography>
                            <Box sx={{ minWidth: 0 }}><Typography variant="body2" noWrap title={item.subject}>{item.subject}</Typography><Typography variant="caption" color="text.secondary" noWrap>{item.client || "Sem cliente"}</Typography></Box>
                            <Typography variant="caption">Ações <b>{item.actions}</b></Typography>
                            <Typography variant="caption">Apont. <b>{item.timeAppointments}</b></Typography>
                            <Typography variant="caption">Horas <b>{item.accountedHours.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}h</b></Typography>
                            <Typography variant="caption">Resp. <b>{item.ownerHistories}</b></Typography>
                            <Typography variant="caption">Status <b>{item.statusHistories}</b></Typography>
                            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", justifyContent: "flex-end" }}>
                              <Chip size="small" color={item.status === "CURRENT" ? "success" : item.status === "ERROR" ? "error" : "warning"} label={item.status === "CURRENT" ? "Atual" : item.status === "ERROR" ? "Erro" : "Pendente"} />
                              <Typography variant="caption" color="text.secondary">{new Date(item.enrichedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</Typography>
                            </Stack>
                          </Box>)}
                        </Stack>
                      </Box>}
                    </Box>}
                  </Box>}
                </Box>
                {movideskPreview && <Box sx={{ mt: 1.25, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 1 }}>
                    <Typography sx={{ fontWeight: 800 }}>Amostra da API</Typography>
                    <Chip size="small" color={movideskPreview.validForImport ? "success" : "warning"} label={movideskPreview.validForImport ? "Apto para importação" : "Revisão necessária"} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary">{movideskPreview.sampleSize} tickets analisados · {movideskPreview.issues.length} inconsistências</Typography>
                  <Box sx={{ mt: 1.25, display: "grid", gridTemplateColumns: { xs: "repeat(2,1fr)", md: "repeat(4,1fr)" }, gap: 1 }}>
                    {["owner","clients","category","serviceFirstLevel","serviceSecondLevel","status","slaAgreement","customFieldValues"].map((field) => <Box key={field}><Typography variant="caption" color="text.secondary">{field}</Typography><Typography variant="body2" sx={{ fontWeight: 750 }}>{movideskPreview.coverage[field] ?? 0}/{movideskPreview.sampleSize}</Typography></Box>)}
                  </Box>
                  {movideskPreview.issues.length > 0 && <Alert severity="warning" sx={{ mt: 1.5 }}>Revise os campos {movideskPreview.requiredFields.join(", ")} antes da carga.</Alert>}
                </Box>}
              </Box>
            </ExecutiveSection>

            {isAdmin && window.techLeadHub && <EmailRecoveryConfiguration />}

            {isAdmin && <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{ justifyContent: "flex-end" }}
            >
              {window.techLeadHub && configuration?.runtime !== "web" && <Button
                variant="outlined"
                startIcon={<FileUploadOutlined />}
                disabled={saving}
                onClick={() => void importEnvironment()}
              >
                Recuperar configurações (.env)
              </Button>}

              <Button
                variant="contained"
                startIcon={
                  saving
                    ? <CircularProgress size={16} color="inherit" />
                    : <SaveOutlined />
                }
                disabled={saving}
                onClick={() => void saveConfiguration()}
              >
                {saving ? "Salvando..." : "Salvar integrações"}
              </Button>
            </Stack>}
          </Stack>}
        </>}
      </Stack>}
    </Box>
  );
}

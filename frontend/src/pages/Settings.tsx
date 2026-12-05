import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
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
  CloudDoneOutlined,
  CloudOffOutlined,
  FileUploadOutlined,
  SaveOutlined,
  SyncOutlined,
  StorageOutlined,
} from "@mui/icons-material";

import {
  useEffect,
  useCallback,
  useState,
} from "react";
import { PageHeader } from "../components/PageHeader";
import { ContentState } from "../components/ContentState";
import { Import } from "./Import";
import { Users } from "./Users";
import { api, getApiErrorMessage } from "../services/api";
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

type ActiveSession = { id: number; clientType: string; deviceName: string | null; appVersion: string | null; ipAddress: string | null; createdAt: string; lastActivityAt: string; user: { id: number; name: string; username: string } };
type PermissionUser = { id:number; name:string; username:string; role:"ADMIN"|"COORDENADOR"|"ANALISTA"; permissions?: string[] | null };
const ROUTINE_PERMISSIONS = [
  ["dashboard","Dashboard"],["tickets","Tickets"],["my-operation","Minha Operação"],["known-problems","Problemas Conhecidos"],
  ["attention","Pontos de Atenção"],["data-quality","Pendências"],["clients","Clientes"],["analysts","Analistas"],
  ["simer-map","Mapa SIMER"],["performance","Desempenho"],["reports","Relatórios"],["corrections","Correções"],
  ["evolutions","Evoluções"],["support","Apoios"],["versions","Versões"],["knowledge","Base de Conhecimento"],
  ["services","Serviços SIMER"],["technical-leadership","Central de Liderança"],["coordination","Central da Coordenação"],["imports","Dados e Sincronizações"],
] as const;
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

export function Settings() {
  const { isAdmin } = useAuth();
  const [section, setSection] = useState<"general" | "data" | "team">(() => window.location.hash === "#dados" ? "data" : window.location.hash === "#equipe" ? "team" : "general");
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
    const selected = new URLSearchParams(window.location.search).get("reportMonth");
    if (selected && /^\d{4}-(0[1-9]|1[0-2])$/.test(selected)) return selected;
    const parts = new Intl.DateTimeFormat("en", { year: "numeric", month: "2-digit", timeZone: "America/Sao_Paulo" }).formatToParts(new Date());
    return `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}`;
  });
  const [testingMovidesk, setTestingMovidesk] = useState(false);
  const [error, setError] =
    useState<string | null>(null);
  const [success, setSuccess] =
    useState<string | null>(null);
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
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

  const loadConfiguration = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [configResult, diagnosticsResult] = await Promise.allSettled([
        api.get<ConfigurationState>("/system-settings"),
        api.get<Diagnostics>("/system-settings/diagnostics"),
      ]);
      if (diagnosticsResult.status === "fulfilled") setDiagnostics(diagnosticsResult.value.data);
      if (isAdmin) {
        try {
          const sessionsResult = await api.get<{ sessions: ActiveSession[] }>("/sessions");
          setSessions(sessionsResult.data.sessions);
        } catch { setSessions([]); }
      }
      if (configResult.status === "rejected") {
        setConfiguration(null);
        throw new Error("Não foi possível verificar as configurações das integrações. Nenhuma credencial foi alterada. Confira o diagnóstico do backend.");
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
        setError("As configurações foram carregadas, mas o diagnóstico da plataforma está temporariamente indisponível.");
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
  }, [isAdmin]);

  useEffect(() => { setAzureHistoricalTest(null); }, [form.organization, form.project, form.pat, azureHistoryMonth]);

  useEffect(() => {
    void loadConfiguration();
    if (isAdmin) void api.get<{users:PermissionUser[]}>("/users").then(r=>setPermissionUsers(r.data.users)).catch(()=>setPermissionUsers([]));
    if (window.techLeadHub?.platform === "win32" && window.techLeadHub.startup) void window.techLeadHub.startup.get().then((state) => setStartupEnabled(state.enabled)).catch(() => undefined);
  }, [isAdmin, loadConfiguration]);

  useEffect(() => {
    if (!configuration?.movideskConfigured) return;
    void refreshMovideskBaseline();
  }, [configuration?.movideskConfigured]);

  useEffect(() => {
    if (movideskBaseline?.status !== "RUNNING") return;
    const timer = window.setInterval(() => { void refreshMovideskBaseline(); }, 5000);
    return () => window.clearInterval(timer);
  }, [movideskBaseline?.status]);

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
      setSessions((current) => current.filter((session) => session.id !== sessionId));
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

  if (loading) {
    return <ContentState kind="loading" title="Carregando configurações" minHeight={360} />;
  }

  return (
    <Box>
      <PageHeader eyebrow="Administração" title="Configurações" description={isAdmin ? "Administração central do TechLead Hub: integrações, sincronizações, acesso e saúde das fontes de dados." : "Consulte o estado das integrações e configurações do TechLead Hub. Alterações são realizadas pelo administrador."} />
      {!isAdmin && <Alert severity="info" sx={{ mb: 2 }}>Visualização somente leitura. Solicite ao administrador qualquer alteração nas integrações ou configurações.</Alert>}
      <Card variant="outlined" sx={{ mb: 2, borderRadius: 3 }}>
        <CardContent sx={{ py: 1.25, "&:last-child": { pb: 1.25 } }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button startIcon={<StorageOutlined />} variant={section === "general" ? "contained" : "text"} onClick={() => { setSection("general"); window.history.replaceState(null, "", "/configuracoes"); }}>Geral</Button>
            {isAdmin && <Button variant={section === "team" ? "contained" : "text"} onClick={() => { setSection("team"); window.history.replaceState(null, "", "/configuracoes#equipe"); }}>Equipe & Permissões</Button>}
            {isAdmin && <Button startIcon={<SyncOutlined />} variant={section === "data" ? "contained" : "text"} onClick={() => { setSection("data"); window.history.replaceState(null, "", "/configuracoes#dados"); }}>Dados & Sincronizações</Button>}
          </Stack>
        </CardContent>
      </Card>
      {isAdmin && section === "data" ? <Import embedded /> : <>
      {isAdmin && section === "team" && <Users embedded />}
      {isAdmin && section === "team" && <Card variant="outlined" sx={{ mb: 2, mt: 2 }}><CardContent>
        <Typography sx={{fontWeight:850}}>Permissões por usuário</Typography>
        <Typography variant="body2" color="text.secondary" sx={{mt:.4,mb:1.5}}>Defina exatamente quais rotinas cada usuário pode acessar. Administradores permanecem com acesso integral.</Typography>
        <FormControl fullWidth size="small" sx={{mb:1.5}}><InputLabel shrink id="settings-select-1-label">Usuário</InputLabel><Select labelId="settings-select-1-label" inputProps={{ id: "settings-select-1", "aria-labelledby": "settings-select-1-label" }} label="Usuário" value={permissionUserId} onChange={e=>setPermissionUserId(Number(e.target.value))} displayEmpty><MenuItem value=""><em>Selecione um usuário</em></MenuItem>{permissionUsers.map(user=><MenuItem key={user.id} value={user.id}>{user.name} · {user.role}</MenuItem>)}</Select></FormControl>
        {permissionUserId!=="" && (()=>{const selected=permissionUsers.find(user=>user.id===permissionUserId);if(!selected)return null;if(selected.role==="ADMIN")return <Alert severity="info">Administradores possuem acesso integral a todas as rotinas.</Alert>;const explicit=Array.isArray(selected.permissions);const defaults=selected.role==="COORDENADOR"?ROUTINE_PERMISSIONS.map(([key])=>key).filter(key=>!["coordination","technical-leadership"].includes(key)):["dashboard","tickets","known-problems","attention","clients","reports","corrections","evolutions","support","versions","knowledge"];const active=explicit?selected.permissions!:defaults;return <Stack spacing={1.5}>
          <Alert severity="info" variant="outlined">Acesso restrito: Central da Coordenação e Liderança Técnica são liberadas individualmente. Por padrão, somente administradores acessam essas telas. Conceda as duas permissões apenas ao usuário autorizado.</Alert>
          <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",md:"repeat(2,minmax(0,1fr))"},gap:1}}>
            {ROUTINE_PERMISSIONS.map(([key,label])=>{const restricted=["coordination","technical-leadership"].includes(key);return <Stack key={key} direction="row" spacing={1} sx={{alignItems:"center",justifyContent:"space-between",border:"1px solid",borderColor:restricted?"warning.main":"divider",borderRadius:2,px:1.5,py:1.1,bgcolor:restricted?"action.hover":"background.paper",transition:"border-color .2s, background-color .2s","&:hover":{borderColor:"primary.main"}}}>
              <Box sx={{minWidth:0}}><Typography variant="body2" sx={{fontWeight:restricted?800:600}}>{label}</Typography>{restricted&&<Typography variant="caption" color="warning.main">Acesso sensível · liberação individual</Typography>}</Box>
              <Switch size="small" slotProps={{input: {"aria-label":`Permitir ${label} para ${selected.name}`}}} disabled={permissionSaving} checked={active.includes(key)} onChange={(_,checked)=>{const next=checked?[...active,key]:active.filter(item=>item!==key);void saveUserPermissions(selected.id,next)}}/>
            </Stack>})}
          </Box>
          <Typography variant="caption" color="text.secondary">As alterações são salvas no servidor e passam a valer nas APIs imediatamente. Ao mudar o perfil de um usuário, as permissões específicas anteriores são redefinidas.</Typography>
        </Stack>})()}
      </CardContent></Card>}

      {section === "general" && <>
      <Card variant="outlined" sx={{ mb: 2 }}><CardContent>
        <Typography sx={{fontWeight:850}}>Notificações</Typography>
        <Typography variant="body2" color="text.secondary" sx={{mt:.4,mb:1.5}}>Escolha quais eventos ficam visíveis neste dispositivo e quais sons são reproduzidos. No sino, você também pode configurar preferências da conta, sincronizadas entre dispositivos.</Typography>
        <Stack>{([["sound","Som das notificações"],["chat","Chat e menções"],["operation","Alertas operacionais e problemas conhecidos"],["appVersion","Novas versões do Hub Suporte Simer"],["simerVersion","Novas versões do SIMER"],["azureCompleted","Correções, Evoluções e APOIOs concluídos"],["azureUpdated","Alterações em Correções, Evoluções e APOIOs"]] as Array<[keyof LocalNotificationPreferences,string]>).map(([key,label])=><Stack key={key} direction="row" sx={{py:.75,alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid",borderColor:"divider"}}><Typography variant="body2">{label}</Typography><Switch size="small" checked={notificationPreferences[key]} onChange={(_,enabled)=>changeNotificationPreference(key,enabled)}/></Stack>)}</Stack>
      </CardContent></Card>


      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}

      <Stack spacing={2.5}>
        <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2.5 }}>
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }} spacing={1}>
              <Typography sx={{ fontWeight: 800 }}>Diagnóstico da plataforma</Typography>
              {isAdmin && <Button size="small" variant="outlined" disabled={credentialHealthBusy} startIcon={credentialHealthBusy ? <CircularProgress size={15} /> : <StorageOutlined />} onClick={() => void diagnoseCredentials()}>
                {credentialHealthBusy ? "Verificando..." : "Diagnosticar credenciais"}
              </Button>}
            </Stack>
            {isAdmin && window.techLeadHub?.configuration?.recoverKey && (
              <Stack spacing={1.25} sx={{ mt: 2 }}>
                <Typography sx={{ fontWeight: 750 }}>Recuperar integrações neste computador</Typography>
                <Typography variant="body2" color="text.secondary">
                  Se Azure ou Movidesk não carregarem após instalar ou atualizar, importe a SYSTEM_CONFIG_KEY original do arquivo .env. A chave será validada com os registros do banco antes de ser armazenada com proteção do Windows. Não use uma chave nova.
                </Typography>
                <Button variant="outlined" startIcon={<FileUploadOutlined />} onClick={() => void importRecoveryKey()} disabled={recoveringKey}>
                  Importar chave do arquivo .env
                </Button>
                <TextField
                  size="small"
                  type="password"
                  fullWidth
                  autoComplete="off"
                  label="SYSTEM_CONFIG_KEY original"
                  value={recoveryKey}
                  onChange={(event) => setRecoveryKey(event.target.value)}
                />
                <Button variant="contained" disabled={recoveringKey || recoveryKey.length < 32} onClick={() => void recoverDesktopKey()}>
                  {recoveringKey ? "Validando..." : "Validar e recuperar neste computador"}
                </Button>
                {recoveryMessage && <Alert severity="info">{recoveryMessage}</Alert>}
              </Stack>
            )}
            {credentialHealth && (
              <Alert severity={credentialHealth.status === "readable" ? "success" : credentialHealth.status === "incompatible" ? "warning" : "error"} sx={{ mt: 1.5 }}>
                <Typography sx={{ fontWeight: 700 }}>{credentialHealth.status === "readable" ? "Credenciais legíveis nesta instância" : credentialHealth.status === "incompatible" ? "Chave incompatível com os registros salvos" : "Diagnóstico indisponível"}</Typography>
                <Typography variant="body2">Origem da chave: {credentialHealth.keySource === "dedicated" ? "SYSTEM_CONFIG_KEY dedicada" : credentialHealth.keySource === "legacy-jwt" ? "JWT_SECRET (legado)" : "não identificada"} · Banco: {credentialHealth.database}</Typography>
                {credentialHealth.message && <Typography variant="body2">{credentialHealth.message}</Typography>}
              </Alert>
            )}
            <Typography variant="body2" color="text.secondary">Versões e disponibilidade do ambiente compartilhado entre Web e Desktop.</Typography>
            <Divider sx={{ my: 2 }} />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(5, minmax(0, 1fr))" }, gap: 1.5 }}>
              {[
                ["Aplicação", diagnostics?.status],
                ["Versão", diagnostics?.appVersion],
                ["Ambiente", diagnostics?.runtime],
                ["Banco", diagnostics?.database?.status],
                ["Latência", diagnostics?.database?.latencyMs == null ? null : `${diagnostics.database.latencyMs} ms`],
              ].map(([label, value]) => <Box key={label}>
                <Typography variant="caption" color="text.secondary">{label}</Typography>
                <Typography sx={{ fontWeight: 750, overflowWrap: "anywhere" }}>{value ?? "—"}</Typography>
              </Box>)}
            </Box>
          </CardContent>
        </Card>

        {isAdmin && <Box component="details" sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2.5, overflow: "hidden", "& summary": { cursor: "pointer", px: 2.5, py: 1.5, fontWeight: 750, bgcolor: "background.paper" } }}>
          <Box component="summary">Sessões e dispositivos · {sessions.length} {sessions.length === 1 ? "sessão ativa" : "sessões ativas"}</Box>
        <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2.5 }}>
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", gap: 1 }}><Box><Typography sx={{ fontWeight: 800 }}>Sessões ativas</Typography><Typography variant="body2" color="text.secondary">Um usuário não pode utilizar Web e Desktop simultaneamente. Sessões inativas expiram conforme a política do servidor.</Typography></Box><Stack direction="row" spacing={1} useFlexGap sx={{flexWrap:"wrap"}}><Chip label={`${sessions.length} ativa(s)`} color="success" variant="outlined" />{diagnostics?.sessionPolicy?.idleTimeoutMinutes ? <Chip label={`Expiração · ${diagnostics.sessionPolicy.idleTimeoutMinutes} min`} variant="outlined" /> : null}</Stack></Stack>
            <Divider sx={{ my: 2 }} />
            <Stack spacing={1}>{sessions.map((session) => <Box key={session.id} sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, p: 1.25, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}><Box sx={{ minWidth: 0 }}><Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}><Typography sx={{ fontWeight: 800 }}>{session.user.name}</Typography><Chip size="small" label={session.clientType === "DESKTOP" ? "Desktop" : "Web"} /><Chip size="small" variant="outlined" label={session.appVersion || "Versão não informada"} /></Stack><Typography variant="caption" color="text.secondary">{session.deviceName || session.user.username} · atividade {new Date(session.lastActivityAt).toLocaleString("pt-BR")}</Typography></Box><Button size="small" color="error" onClick={() => void revokeSession(session.id)}>Encerrar</Button></Box>)}{!sessions.length && <Typography variant="body2" color="text.secondary">Nenhuma sessão ativa.</Typography>}</Stack>
          </CardContent>
        </Card>


        </Box>}

        {isAdmin && window.techLeadHub?.platform === "win32" && window.techLeadHub.startup && <Card elevation={0} sx={{ border: "1px solid", borderColor: startupEnabled ? "rgba(24,199,122,.28)" : "divider", borderRadius: 2.5, background: startupEnabled ? "linear-gradient(120deg,rgba(24,199,122,.055),transparent)" : undefined }}>
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack direction={{xs:"column",sm:"row"}} spacing={2} sx={{alignItems:{sm:"center"},justifyContent:"space-between"}}>
              <Box><Typography sx={{fontWeight:850}}>Inicialização com o Windows</Typography><Typography variant="body2" color="text.secondary">Mantenha o Hub Suporte Simer disponível desde o início da sessão para receber atualizações e avisos operacionais.</Typography></Box>
              <Stack direction="row" spacing={1} sx={{alignItems:"center"}}><Chip size="small" color={startupEnabled?"success":"default"} variant="outlined" label={startupEnabled?"Automático":"Manual"}/><Switch checked={startupEnabled} disabled={startupSaving} onChange={(_,checked)=>void changeStartup(checked)} slotProps={{input:{"aria-label":"Iniciar Hub Suporte Simer com o Windows"}}}/></Stack>
            </Stack>
          </CardContent>
        </Card>}

        {window.techLeadHub && configuration?.runtime !== "web" && <Card
          elevation={0}
          sx={{
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 2.5,
          }}
        >
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{
                alignItems: { xs: "flex-start", sm: "center" },
                justifyContent: "space-between",
              }}
            >
              <Box>
                <Typography sx={{ fontWeight: 800 }}>
                  Banco de dados
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Informe uma nova URL somente quando precisar trocar a conexão.
                </Typography>
              </Box>

              <Chip
                icon={
                  configuration?.databaseConfigured
                    ? <StorageOutlined />
                    : <CloudOffOutlined />
                }
                label={
                  configuration?.databaseConfigured
                    ? "Configurado"
                    : configuration === null ? "Não foi possível verificar" : "Não configurado"
                }
                color={
                  configuration?.databaseConfigured
                    ? "success"
                    : "warning"
                }
                variant="outlined"
              />
            </Stack>

            <Divider sx={{ my: 2 }} />

            <TextField
              fullWidth
              type="password"
              label="Nova DATABASE_URL"
              value={form.databaseUrl}
              onChange={(event) =>
                updateField("databaseUrl", event.target.value)
              }
              placeholder={
                configuration?.databaseConfigured
                  ? "Banco configurado · endereço oculto"
                  : "Não configurado"
              }
              disabled={!isAdmin}
              autoComplete="new-password"
              helperText="A conexão atual não é exibida por segurança."
            />
          </CardContent>
        </Card>}

        <Card variant="outlined" sx={{borderRadius:2.5}}><CardContent sx={{p:{xs:2,md:2.5}}}>
          <Typography sx={{fontWeight:800}}>Previsão do tempo</Typography>
          <Typography variant="body2" color="text.secondary" sx={{mb:2}}>Chave compartilhada entre Web e Desktop. A cidade continua individual, no calendário de cada usuário.</Typography>
          <TextField fullWidth type="password" label="Nova chave WeatherAPI" value={form.weatherApiKey} disabled={!isAdmin}
            onChange={event=>updateField("weatherApiKey",event.target.value)} autoComplete="new-password"
            placeholder={configuration?.weatherConfigured?"Chave configurada · valor oculto":"Não configurada"}
            helperText={configuration?.weatherCredentialSource==="environment"?"O backend tenta compartilhar a chave deste ambiente ao iniciar. O Desktop precisa acessar o mesmo banco e usar a chave de configuração do Hub.":"A chave é validada ao salvar e fica criptografada no banco compartilhado."}/>
        </CardContent></Card>
        <Card
          elevation={0}
          sx={{
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 2.5,
          }}
        >
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1.5}
              sx={{
                alignItems: { xs: "flex-start", sm: "center" },
                justifyContent: "space-between",
              }}
            >
              <Box>
                <Typography sx={{ fontWeight: 800 }}>
                  Azure DevOps
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Configure a leitura de Correções, Evoluções e APOIOs.
                </Typography>
              </Box>

              <Chip
                icon={
                  configuration?.patConfigured
                    ? <CloudDoneOutlined />
                    : <CloudOffOutlined />
                }
                label={
                  configuration?.patConfigured
                    ? "Credencial configurada"
                    : configuration === null ? "Não foi possível verificar" : "Não configurado"
                }
                color={
                  configuration?.patConfigured
                    ? "info"
                    : "default"
                }
                variant="outlined"
              />
            </Stack>

            <Divider sx={{ my: 2 }} />

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  md: "repeat(2, minmax(0, 1fr))",
                },
                gap: 2,
              }}
            >
              <TextField
                label="Organização"
                value={form.organization}
                disabled={!isAdmin}
                onChange={(event) =>
                  updateField("organization", event.target.value)
                }
                helperText="Nome ou URL da organização Azure DevOps."
              />

              <TextField
                label="Projeto"
                value={form.project}
                disabled={!isAdmin}
                onChange={(event) =>
                  updateField("project", event.target.value)
                }
                helperText="Nome, GUID ou URL do projeto da carteira."
              />

              <TextField
                label="Wiki"
                value={form.wiki}
                disabled={!isAdmin}
                onChange={(event) =>
                  updateField("wiki", event.target.value)
                }
              />

              <TextField
                type="password"
                label="Novo PAT"
                value={form.pat}
                disabled={!isAdmin}
                onChange={(event) =>
                  updateField("pat", event.target.value)
                }
                autoComplete="new-password"
                placeholder={
                  configuration?.patConfigured
                    ? "PAT configurado · valor oculto"
                    : "Não configurado"
                }
                helperText={configuration?.azureCredentialSource === "central"
                  ? "PAT salvo no Hub. Esta configuração prevalece sobre o .env do serviço."
                  : configuration?.azureCredentialSource === "environment" ? "PAT carregado do ambiente do serviço. Preencha para salvar uma nova credencial no Hub." : "Informe um PAT com leitura de Work Items e acesso ao projeto."}
              />
            </Box>
            {isAdmin && <Stack direction="row" spacing={1} sx={{ mt: 2, justifyContent: "flex-end" }}>
              <Button variant="outlined" disabled={saving || testingAzure || (!configuration?.patConfigured && !form.pat.trim())} onClick={() => void testAzureConnection()}>
                {testingAzure ? "Testando..." : form.pat.trim() ? "Testar novo PAT" : "Testar conexão atual"}
              </Button>
            </Stack>}
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Ao alterar PAT, organização ou projeto, o Hub valida a conexão antes de salvar. Uma resposta de login ou HTML não confirma acesso à API.
            </Typography>
            <Divider sx={{ my: 2 }} />
            {isAdmin && <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ alignItems: { sm: "center" } }}>
              <TextField label="Mês do relatório" type="month" value={azureHistoryMonth} onChange={event => setAzureHistoryMonth(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ minWidth: 210 }} />
              <Button variant="outlined" disabled={saving || testingAzure || !azureHistoryMonth || (!configuration?.patConfigured && !form.pat.trim())} onClick={() => void testAzureConnection(true)}>
                {testingAzure ? "Testando..." : "Testar histórico do mês"}
              </Button>
            </Stack>}
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Verifica os mesmos campos, revisões e snapshots de abertura/fechamento usados pelo report. O teste usa uma amostra e não aprova os totais do mês.
            </Typography>
            {azureHistoricalTest && <Box sx={{ mt: 2 }}>
              <Alert severity={azureHistoricalTest.ok ? "info" : "warning"} sx={{ mb: 1 }}>
                Histórico de {azureHistoricalTest.month}: {azureHistoricalTest.ok ? "testes de acesso concluídos" : "há consultas pendentes"}. {azureHistoricalTest.note}
              </Alert>
              {azureHistoricalTest.checks.map(check => <Box key={check.key} sx={{ py: 1, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "minmax(180px, 1fr) 2fr" }, gap: 1, borderBottom: "1px solid", borderColor: "divider" }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Typography variant="body2" sx={{ fontWeight: 750 }}>{check.label}</Typography>
                  <Chip size="small" color={check.status === "failed" ? "warning" : check.status === "ok" ? "success" : "default"} label={check.status === "ok" ? "Respondeu" : check.status === "empty" ? "Amostra vazia" : check.status === "failed" ? "Falhou" : "Não testado"} />
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{check.message ?? "Resposta JSON válida da API."}</Typography>
              </Box>)}
            </Box>}
          </CardContent>
        </Card>

        <Card elevation={0} sx={{ mb: 2, border: "1px solid", borderColor: "divider", borderRadius: 2.5 }}>
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Typography sx={{ fontWeight: 800 }}>Notificações de fluxos do Teams</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Processos independentes do alerta AgriQ. As URLs dos Workflows são armazenadas criptografadas e nunca retornam à tela; deixe esses campos vazios para manter as URLs cadastradas.
            </Typography>
            {!configuration?.teamsWorkflows?.ticketBaseUrlConfigured && <Alert severity="warning" sx={{ mt: 1.5 }}>
              Informe a URL base do Movidesk abaixo para habilitar os links de atendimento nos cards.
            </Alert>}
            <TextField
              fullWidth
              disabled={!isAdmin}
              label="URL base do Movidesk"
              value={teamsWorkflowForm.ticketBaseUrl}
              onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, ticketBaseUrl: event.target.value }))}
              placeholder="https://suporte.aliare.co"
              helperText="Usada para montar os links Ticket/Edit/{id} nos cards; compartilhada entre as instalações."
              sx={{ mt: 2 }}
            />
            <Divider sx={{ my: 2 }} />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(260px, .8fr) minmax(300px, 1.2fr)" }, gap: 2, alignItems: "center" }}>
              <FormControlLabel
                control={<Switch disabled={!isAdmin} checked={teamsWorkflowForm.supportTicketsEnabled} onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, supportTicketsEnabled: event.target.checked }))} />}
                label={<Box><Typography variant="body2" sx={{ fontWeight: 750 }}>Ticket Novo na carteira SIMER</Typography><Typography variant="caption" color="text.secondary">Grupo Suporte SIMER | Cooperativa</Typography></Box>}
              />
              <TextField disabled={!isAdmin} type="password" autoComplete="new-password" label="URL do Workflow de tickets" value={teamsWorkflowForm.supportTicketsWebhookUrl} onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, supportTicketsWebhookUrl: event.target.value }))} placeholder={configuration?.teamsWorkflows?.supportTicketsWebhookConfigured ? "Configurada · valor oculto" : "Não configurada"} helperText={configuration?.teamsWorkflows?.supportTicketsWebhookConfigured ? "URL já configurada; valor oculto." : "URL HTTPS fornecida pelo Workflow do Teams."} />

              <FormControlLabel
                control={<Switch disabled={!isAdmin} checked={teamsWorkflowForm.taskCreatedEnabled} onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, taskCreatedEnabled: event.target.checked }))} />}
                label={<Box><Typography variant="body2" sx={{ fontWeight: 750 }}>Apoio ou correção criada no Azure</Typography><Typography variant="caption" color="text.secondary">Tayson, Renan, Alan e Luiz Antônio · com vínculo Movidesk</Typography></Box>}
              />
              <TextField disabled={!isAdmin} type="password" autoComplete="new-password" label="URL do Workflow de tasks criadas" value={teamsWorkflowForm.taskCreatedWebhookUrl} onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, taskCreatedWebhookUrl: event.target.value }))} placeholder={configuration?.teamsWorkflows?.taskCreatedWebhookConfigured ? "Configurada · valor oculto" : "Não configurada"} helperText={configuration?.teamsWorkflows?.taskCreatedWebhookConfigured ? "URL já configurada; valor oculto." : "URL HTTPS fornecida pelo Workflow do Teams."} />

              <FormControlLabel
                control={<Switch disabled={!isAdmin} checked={teamsWorkflowForm.taskRegistroEnabled} onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, taskRegistroEnabled: event.target.checked }))} />}
                label={<Box><Typography variant="body2" sx={{ fontWeight: 750 }}>Apoio ou correção retornou para Registro</Typography><Typography variant="caption" color="text.secondary">Retornos dos quatro analistas no grupo N3</Typography></Box>}
              />
              <TextField disabled={!isAdmin} type="password" autoComplete="new-password" label="URL do Workflow do N3 · Registro" value={teamsWorkflowForm.taskRegistroWebhookUrl} onChange={(event) => setTeamsWorkflowForm((current) => ({ ...current, taskRegistroWebhookUrl: event.target.value }))} placeholder={configuration?.teamsWorkflows?.taskRegistroWebhookConfigured ? "Configurada · valor oculto" : "Não configurada"} helperText={configuration?.teamsWorkflows?.taskRegistroWebhookConfigured ? "URL já configurada; valor oculto." : "URL HTTPS fornecida pelo Workflow específico do N3."} />
            </Box>
            {isAdmin && <Stack direction="row" sx={{ mt: 2, justifyContent: "flex-end" }}>
              <Button variant="contained" disabled={savingTeamsWorkflows} onClick={() => void saveTeamsWorkflows()}>{savingTeamsWorkflows ? "Salvando fluxos..." : "Salvar fluxos do Teams"}</Button>
            </Stack>}
          </CardContent>
        </Card>

        <Card elevation={0} sx={{ border: "1px solid", borderColor: configuration?.movideskConfigured ? "rgba(24,199,122,.28)" : "divider", borderRadius: 2.5 }}>
          <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
              <Box>
                <Typography sx={{ fontWeight: 800 }}>Movidesk</Typography>
                <Typography variant="body2" color="text.secondary">Fonte operacional de tickets. Sincronização automática incremental a cada 5 minutos por padrão (configurável no backend).</Typography>
              </Box>
              <Chip icon={configuration?.movideskConfigured ? <CloudDoneOutlined /> : <CloudOffOutlined />} label={configuration?.movideskConfigured ? "Token configurado" : configuration === null ? "Não foi possível verificar" : "Não configurado"} color={configuration?.movideskConfigured ? "success" : "default"} variant="outlined" />
            </Stack>
            <Divider sx={{ my: 2 }} />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
              <TextField label="Endpoint da API" value={form.movideskUrl} disabled={!isAdmin} onChange={(event) => updateField("movideskUrl", event.target.value)} />
              <TextField type="password" label="Novo token Movidesk" value={form.movideskToken} disabled={!isAdmin} onChange={(event) => updateField("movideskToken", event.target.value)} autoComplete="new-password" placeholder={configuration?.movideskConfigured ? "Token configurado · valor oculto" : "Não configurado"} helperText="O token atual nunca é exibido e fica criptografado no banco." />
            </Box>
            {isAdmin && <Stack direction="row" spacing={1} sx={{ mt: 2, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button variant="outlined" disabled={saving || testingMovidesk || (!configuration?.movideskConfigured && !form.movideskToken.trim())} onClick={() => void testMovideskConnection()}>{testingMovidesk ? "Testando..." : form.movideskToken.trim() ? "Testar novo token" : "Testar conexão atual"}</Button>
              <Button variant="outlined" disabled={saving || previewingMovidesk || !configuration?.movideskConfigured || Boolean(form.movideskToken.trim())} onClick={() => void previewMovidesk()}>{previewingMovidesk ? "Validando amostra..." : "Validar amostra (25)"}</Button>
              <Button variant="contained" disabled={saving || testingMovidesk || previewingMovidesk || !form.movideskToken.trim()} onClick={() => void saveAndTestMovidesk()}>{saving ? "Validando e salvando..." : "Validar e substituir token"}</Button>
            </Stack>}
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Um novo token só substitui a credencial atual após validação bem-sucedida. Em caso de erro, o token anterior é preservado.
            </Typography>
            <Box sx={{ mt: 2, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
                <Box>
                  <Typography sx={{ fontWeight: 800 }}>Baseline Movidesk</Typography>
                  <Typography variant="body2" color="text.secondary">{movideskBaseline?.completed ? `Concluído · ${movideskBaseline.database.tickets} tickets na base` : movideskBaseline?.status === "RUNNING" ? "Carga FULL em execução em segundo plano." : "Pronto para a primeira carga completa."}</Typography>
                </Box>
                {isAdmin && <Button variant="contained" disabled={baselineBusy || movideskBaseline?.status === "RUNNING" || movideskBaseline?.completed || !movideskPreview?.validForImport} onClick={() => void startMovideskBaseline()}>{movideskBaseline?.status === "RUNNING" ? "FULL em execução" : movideskBaseline?.completed ? "Baseline concluído" : "Iniciar carga FULL"}</Button>}
              </Stack>
              {movideskBaseline?.result && <Typography variant="body2" sx={{ mt: 1 }}>Páginas: <b>{movideskBaseline.result.pages}</b> · Lidos: <b>{movideskBaseline.result.totalRows}</b> · Novos: <b>{movideskBaseline.result.created}</b> · Atualizados: <b>{movideskBaseline.result.updated}</b> · Erros: <b>{movideskBaseline.result.errors}</b></Typography>}
              {!movideskPreview?.validForImport && !movideskBaseline?.completed && <Alert severity="info" sx={{ mt: 1 }}>Valide a amostra da API para liberar a primeira carga FULL.</Alert>}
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
                      {recentEnrichments.map((item) => <Box key={item.ticketId} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "110px minmax(220px,1fr) 90px 90px 90px 100px 100px 150px" }, gap: 1, alignItems: "center", p: 1, border: "1px solid", borderColor: "divider", borderRadius: 1.25 }}>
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
            {movideskPreview && <Box sx={{ mt: 2, p: 1.5, border: "1px solid", borderColor: movideskPreview.validForImport ? "success.main" : "warning.main", borderRadius: 1.5 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: 1 }}>
                <Typography sx={{ fontWeight: 800 }}>Pré-validação da API · somente leitura</Typography>
                <Chip size="small" color={movideskPreview.validForImport ? "success" : "warning"} label={movideskPreview.validForImport ? "Apto para importação" : "Revisão necessária"} />
              </Stack>
              <Typography variant="body2" color="text.secondary">{movideskPreview.sampleSize} ticket(s) analisados · {movideskPreview.issues.length} incompatibilidade(s) obrigatória(s) · nenhum dado gravado.</Typography>
              <Box sx={{ mt: 1.25, display: "grid", gridTemplateColumns: { xs: "repeat(2,1fr)", md: "repeat(4,1fr)" }, gap: 1 }}>
                {["owner","clients","category","serviceFirstLevel","serviceSecondLevel","status","slaAgreement","customFieldValues"].map((field) => <Box key={field}><Typography variant="caption" color="text.secondary">{field}</Typography><Typography variant="body2" sx={{ fontWeight: 750 }}>{movideskPreview.coverage[field] ?? 0}/{movideskPreview.sampleSize}</Typography></Box>)}
              </Box>
              {movideskPreview.issues.length > 0 && <Alert severity="warning" sx={{ mt: 1.5 }}>Há tickets sem {movideskPreview.requiredFields.join(", ")}. A carga FULL deve permanecer bloqueada até revisão.</Alert>}
            </Box>}
          </CardContent>
        </Card>

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{ justifyContent: "flex-end" }}
        >
          {isAdmin && window.techLeadHub && configuration?.runtime !== "web" && <Button
            variant="outlined"
            startIcon={<FileUploadOutlined />}
            disabled={saving}
            onClick={() => void importEnvironment()}
          >
            Recuperar configurações (.env)
          </Button>}

          {isAdmin && <Button
            variant="contained"
            startIcon={
              saving
                ? <CircularProgress size={16} color="inherit" />
                : <SaveOutlined />
            }
            disabled={saving}
            onClick={() => void saveConfiguration()}
          >
            {saving ? "Salvando..." : "Salvar configurações"}
          </Button>}
        </Stack>
      </Stack>
      </>}
      </>}
    </Box>
  );
}

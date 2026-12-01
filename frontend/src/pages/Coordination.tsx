import { KpiGrid } from "../components/KpiGrid";
import { ClientExecutiveReportPanel } from "../components/BomJesusReportPanel";
import { CoordinationFilters } from "../components/CoordinationFilters";
import { CoordinationSlaTrend } from "../components/CoordinationSlaTrend";
import { ExecutiveSection } from "../components/ExecutiveSection";
import { AsyncState } from "../components/AsyncState";
import { ContentState } from "../components/ContentState";
import {
  GroupsOutlined,
  InfoOutlined,
  RadarOutlined,} from "@mui/icons-material";
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Drawer,
  Divider,
  Button,
  LinearProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  useTheme,
  Tooltip,
  Stack,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { KpiCard } from "../components/KpiCard";
import { ExportTicketsButton } from "../components/ExportTicketsButton";
import { DetailFieldGrid, DetailPanelHeader, DetailSection } from "../components/DetailPanel";
import { analyticalPanelSx, detailDrawerPaperSx } from "../theme/layoutTokens";
import { PageHeader } from "../components/PageHeader";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { api, getApiErrorMessage } from "../services/api";
import { aliareColors } from "../theme/theme";
import { coordinationRangeDays, defaultCoordinationFilters, formatCoordinationRange, type CoordinationFilterValues } from "../utils/coordinationPeriod";
import type { CoordinationSlaMeasurement, SlaMonthlyTrend } from "../utils/coordinationSlaTrend";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";

type Data = {
  generatedAt: string;
  indicators: Record<string, number>;
  workload: Array<{ analyst: string; tickets: number; workItems: number; total: number }>;
  serviceAnalytics: {
    totalOpenTickets: number; classifiedServices: number; specificServices: number; withoutService: number;
    genericService: number; suspectedMismatch: number; classificationRate: number; catalogSize: number; periodDays?: number;
    ranking: Array<{ service: string; count: number }>;
    genericRanking?: Array<{ service: string; count: number }>;
    moduleRanking: Array<{ module: string; count: number }>;
    clientQuality: Array<{ client: string; total: number; issues: number; rate: number }>;
    analystQuality: Array<{ analyst: string; total: number; issues: number; rate: number }>;
    thirdLevel: { classified: number; missing: number; rate: number; ranking: Array<{ service: string; count: number }> };
  };
  integrations: Record<string, { configured: boolean; connected: boolean; items: number }>;
  scope: { coordinator: string; analysts: string[]; clients: string[] };
  intelligence: {
    health: "critical" | "attention" | "stable";
    medianLoad: number;
    overloadedAnalysts: Array<{ analyst: string; tickets: number; workItems: number; total: number }>;
    priorities: Array<{ key: string; kind: DetailKind; severity: "critical" | "high" | "medium"; title: string; count: number; description: string; action: string }>;
  };
  microsoft: {
    connected: boolean;
    plannerTasks: Array<{ id: string; title: string; percentComplete: number; dueDateTime?: string }>;
    events: Array<{ id: string; subject: string; start?: { dateTime?: string } }>;
    teams: Array<{ id: string; displayName: string }>;
    warnings: string[];
  };
};

type CsatOverview = {
  periodDays: number;
  period?: { start: string; end: string | null };
  summary: { responses: number; average: number; positivePct: number; comments: number };
  distribution: Array<{ value: number; count: number }>;
  monthly: Array<{ month: string; responses: number; average: number; positivePct: number }>;
  byClient: Array<{ name: string; responses: number; average: number; positivePct: number }>;
  byAnalyst: Array<{ name: string; responses: number; average: number; positivePct: number }>;
  byService: Array<{ name: string; responses: number; average: number; positivePct: number }>;
  recent: Array<{ id: string; ticketId: number | null; subject: string; client: string | null; owner: string | null; value: number | null; commentary: string | null; responseDate: string | null; service: string }>;
};

type IntegrationHealth = { tickets: number; linkedTasks: number; azureItems: number; csatResponses: number; catalogServices: number; taskLinkCoveragePct: number; serviceCoveragePct: number; causeCoveragePct: number; businessAreaCoveragePct: number; latestCsatSyncAt: string | null; latestCsatResponseAt: string | null; latestCatalogSyncAt: string | null; sources: Record<string,string> };
type IntegrationDetailRecord = {
  total: number; loaded: number; truncated: boolean;
  tickets: Array<{movideskId:number; protocol:string|null; subject:string; status:string; urgency:string|null; client:string|null; owner:string|null; createdDate:string; lastUpdate:string|null; taskNumber:number|null; taskStatus:string|null; taskTitle:string|null; service:string|null; serviceFirstLevel:string|null; serviceSecondLevel:string|null; serviceThirdLevel:string|null; category:string|null; cause:string|null; workItem?:{id:number;title:string;state:string;remoteUrl:string|null}|null}>;
  workItems: Array<{id:number;workItemType:string;title:string;state:string;client:string|null;assignedToName:string|null;movideskTicket:number|null;azureChangedAt:string|null;remoteUrl:string|null}>;
  services: Array<{id:number;name:string;parentServiceId:number|null;defaultCategory:string|null;defaultUrgency:string|null;syncedAt:string;ticketCount:number}>;
};

type SlaBreakdown = { total:number; concluded:number; openDevelopment:number; avgSupportMinutes:number; avgFactoryMinutes:number; avgTotalMinutes:number; supportWithinOla:number; factoryWithinOla:number; totalWithinSla:number };

type SlaDevelopment = {
  periodDays: number;
  rule: { taskEndState: string; schedule: string; profile: string; supportStart?:string;supportEnd?:string;factoryStart?:string;factoryEnd?:string };
  dataQuality: { bugsInPeriod: number; linked: number; linkageRate?:number; missingAzure: number; missingTaskCreatedAt: number; missingPriority: number; invalidTimeline?: number };
  health?:{score:number;status:"stable"|"attention"|"critical";formula:string;components:Array<{key:string;label:string;score:number;weight:number;detail:string}>;alerts:Array<{severity:"warning"|"error";title:string;detail:string}>};
  summary: { bugsWithTask: number; concluded: number; openDevelopment: number; avgSupportMinutes: number; avgFactoryMinutes: number; avgTotalMinutes: number; supportWithinOla: number; factoryWithinOla: number; totalWithinSla: number; openFactoryOverOla?: number; openTotalOverSla?: number };
  byPriority: Array<{ priority: string; total: number; concluded: number; avgSupportMinutes: number; avgFactoryMinutes: number; avgTotalMinutes: number; supportWithinOla: number; factoryWithinOla: number; totalWithinSla: number; rows:number[] }>;
  monthly: SlaMonthlyTrend[];
  owners: Array<SlaBreakdown & { owner:string; rows:number[] }>;
  clients: Array<SlaBreakdown & { client:string; rows:number[] }>;
  outliers: { total: number; support: number; factory: number; totalSla: number; critical: number; top: Array<SlaRow> };
  rows: SlaRow[];
};

type SlaRow = CoordinationSlaMeasurement & { subject:string; client:string|null; owner:string; taskNumber:number; taskTitle?:string|null; taskState?:string|null; urgency:string; supportMinutes:number; factoryMinutes:number|null; totalMinutes:number|null; bottleneck:string };
type CsatDetail = { periodDays:number; total:number; truncated:boolean; items:Array<{ id:string; ticketId:number|null; subject:string; client:string|null; owner:string|null; taskNumber:number|null; service:string; value:number|null; commentary:string|null; responseDate:string|null }> };

type DetailKind = "backlog" | "critical" | "stale" | "dueSoon" | "overdue" | "blocked" | "unassigned" | "analyst" | "service" | "serviceThirdLevel" | "serviceModule" | "serviceClient" | "serviceAnalyst";
type DetailData = {
  kind: DetailKind; analyst: string | null; total: number; loaded?: number; truncated: boolean;
  tickets: Array<{ movideskId: number; subject: string; status: string; urgency: string | null; client: string | null; owner: string | null; lastUpdate: string | null; dueDate: string | null; taskNumber: number | null; registeredVersion: string | null; deliveredVersion: string | null; service: string | null; serviceFirstLevel: string | null; serviceSecondLevel: string | null; serviceThirdLevel: string | null; category: string | null; cause: string | null }>;
  workItems: Array<{ id: number; workItemType: string; title: string; state: string; client: string | null; assignedToName: string | null; createdByName: string | null; criticality: string | null; blockedProcess: boolean | null; movideskTicket: number | null; registeredVersion: string | null; deliveredVersion: string | null; azureChangedAt: string | null; remoteUrl: string | null }>;
};

const fiveCardGridSx = {
  gridTemplateColumns: { xs: "minmax(0,1fr)", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(6,minmax(0,1fr))", xl: "repeat(5,minmax(0,1fr))" },
  "& > *": { gridColumn: { lg: "span 2", xl: "auto" } },
  "& > :nth-child(n+4)": { gridColumn: { lg: "span 3", xl: "auto" } },
  "& > :last-child": { gridColumn: { sm: "1 / -1", lg: "span 3", xl: "auto" } },
} as const;
const fourCardGridSx = { gridTemplateColumns: { lg: "repeat(4,minmax(0,1fr))" } } as const;
const mainCardGridSx = {
  gridTemplateColumns: { xs: "minmax(0,1fr)", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(12,minmax(0,1fr))" },
  "& > *": { gridColumn: { lg: "span 3" } },
  "& > :nth-child(n+5)": { gridColumn: { lg: "span 4" } },
  "& > :last-child": { gridColumn: { sm: "1 / -1", lg: "span 4" } },
} as const;

export function Coordination() {
  const navigate = useNavigate();
  const theme = useTheme();
  const chartColors = [aliareColors.info, aliareColors.green, aliareColors.warning, aliareColors.purple, "#ff6b57", "#22d3ee"];
  const rankingRowSx = {
    justifyContent: "flex-start",
    textTransform: "none",
    color: "text.primary",
    borderRadius: 2,
    px: 1,
    py: .8,
    minHeight: 42,
    transition: "transform .16s ease, background-color .16s ease",
    "&:hover": { bgcolor: "action.hover", transform: "translateX(2px)" },
  } as const;
  const [data, setData] = useState<Data | null>(null);
  const [capacity, setCapacity] = useState<{ days: number; businessDays: number; hoursPerDay: number; expectedHours: number; registeredHours: number; coverageRate: number | null; dataSource?: string; hasRegisteredTimeData?: boolean; analysts: Array<{ analyst: string; expectedHours: number; registeredHours: number; coverageRate: number | null }> } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTitle, setDetailTitle] = useState("");
  const [detailError, setDetailError] = useState("");
  const [details, setDetails] = useState<DetailData | null>(null);
  const [filters, setFilters] = useState(defaultCoordinationFilters);
  const [slaDevelopment, setSlaDevelopment] = useState<SlaDevelopment | null>(null);
  const [slaLoading, setSlaLoading] = useState(true);
  const [slaError, setSlaError] = useState("");
  const [csat, setCsat] = useState<CsatOverview | null>(null);
  const [csatLoading, setCsatLoading] = useState(true);
  const [integrationHealth, setIntegrationHealth] = useState<IntegrationHealth | null>(null);
  const [integrationRecords, setIntegrationRecords] = useState<IntegrationDetailRecord | null>(null);
  const [integrationRecordsLoading, setIntegrationRecordsLoading] = useState(false);
  const [integrationRecordsError, setIntegrationRecordsError] = useState("");
  const [slaDetail, setSlaDetail] = useState<{ title:string; rows:SlaRow[] } | null>(null);
  const [csatDetail, setCsatDetail] = useState<CsatDetail | null>(null);
  const [csatDetailTitle, setCsatDetailTitle] = useState("");
  const [csatDetailLoading, setCsatDetailLoading] = useState(false);
  const [csatDetailError, setCsatDetailError] = useState("");
  const [integrationDrawerOpen, setIntegrationDrawerOpen] = useState(false);
  const [integrationDetailKey, setIntegrationDetailKey] = useState<"tickets" | "links" | "azure" | "services">("tickets");
  const [slaComponentDetail, setSlaComponentDetail] = useState<{label:string;detail:string;weight:number;score:number}|null>(null);
  const [slaInfoDrawerOpen, setSlaInfoDrawerOpen] = useState(false);

  const { startDate, endDate } = filters;
  const periodParams = useMemo(() => ({
    startDate, endDate, days: coordinationRangeDays({ startDate, endDate }),
  }), [startDate, endDate]);
  const periodLabel = formatCoordinationRange(filters);
  const summaryRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const csatDetailRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    detailRequest.current?.abort();
    csatDetailRequest.current?.abort();
  }, []);

  function applyFilters(next: CoordinationFilterValues) {
    if (next.startDate !== startDate || next.endDate !== endDate) {
      summaryRequest.current?.abort();
      setLoading(true);
      setData(null);
      setCapacity(null);
      setIntegrationHealth(null);
      setSlaLoading(true);
      setSlaDevelopment(null);
      setCsatLoading(true);
      setCsat(null);
      setSlaDetail(null);
      setSlaComponentDetail(null);
      setIntegrationDrawerOpen(false);
      closeDetails();
      closeCsatDetails();
    }
    setFilters(next);
  }

  const load = useCallback(async (showLoading = false) => {
    summaryRequest.current?.abort();
    const controller = new AbortController();
    summaryRequest.current = controller;
    try {
      if (showLoading) setLoading(true);
      setError("");
      const response = await api.get<Data>("/coordination/summary", {
        signal: controller.signal, params: { ...periodParams, serviceDays: periodParams.days },
      });
      if (!controller.signal.aborted) setData(response.data);
      if (!controller.signal.aborted && !showLoading) setRefreshVersion(value => value + 1);
    } catch (requestError: unknown) {
      if (controller.signal.aborted) return;
      setError(getApiErrorMessage(requestError, "Não foi possível carregar a central."));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [periodParams]);

  useEffect(() => {
    void load(true);
    return () => summaryRequest.current?.abort();
  }, [load]);

  useVisiblePolling(() => load(), 120_000);

  useEffect(() => {
    if (!data) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.get("/coordination/productivity-capacity", { params: periodParams, signal: controller.signal })
        .then(response => { if (!controller.signal.aborted) setCapacity(response.data); })
        .catch(() => { if (!controller.signal.aborted) setCapacity(null); });
    }, 120);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [data, periodParams, refreshVersion]);

  useEffect(() => {
    const controller = new AbortController();
    api.get<IntegrationHealth>("/coordination/integration-health", { params: periodParams, signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setIntegrationHealth(response.data); })
      .catch(() => { if (!controller.signal.aborted) setIntegrationHealth(null); });
    return () => controller.abort();
  }, [periodParams, refreshVersion]);

  useEffect(() => {
    if (!integrationDrawerOpen) return;
    const controller = new AbortController();
    setIntegrationRecordsLoading(true);
    setIntegrationRecordsError("");
    api.get<IntegrationDetailRecord>("/coordination/integration-details", {
      params: { kind: integrationDetailKey, ...periodParams },
      signal: controller.signal,
    }).then(response => { if (!controller.signal.aborted) setIntegrationRecords(response.data); })
      .catch(requestError => { if (!controller.signal.aborted) { setIntegrationRecords(null); setIntegrationRecordsError(getApiErrorMessage(requestError, "Não foi possível carregar os registros.")); } })
      .finally(() => { if (!controller.signal.aborted) setIntegrationRecordsLoading(false); });
    return () => controller.abort();
  }, [integrationDrawerOpen, integrationDetailKey, periodParams]);

  useEffect(() => {
    const controller = new AbortController();
    setSlaLoading(true);
    setSlaError("");
    api.get<SlaDevelopment>("/coordination/sla-development", {
      params: periodParams, signal: controller.signal,
    })
      .then(response => { if (!controller.signal.aborted) setSlaDevelopment(response.data); })
      .catch(error => {
        if (controller.signal.aborted) return;
        setSlaDevelopment(null);
        setSlaError(getApiErrorMessage(error, "Não foi possível carregar a análise SLA × OLA."));
      })
      .finally(() => { if (!controller.signal.aborted) setSlaLoading(false); });
    return () => controller.abort();
  }, [periodParams, refreshVersion]);

  const formatHours = (minutes: number) => minutes ? `${(minutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h` : "—";
  const clampPercent = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const rate = (within: number, total: number) => total ? clampPercent(Math.round(within / total * 1000) / 10) : 0;
  const rateLabel = (within: number, total: number) => total ? `${rate(within, total).toLocaleString("pt-BR")}%` : "N/D";

  useEffect(() => {
    const controller = new AbortController();
    setCsatLoading(true);
    api.get<CsatOverview>("/coordination/csat", { params: periodParams, signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setCsat(response.data); })
      .catch(() => { if (!controller.signal.aborted) setCsat(null); })
      .finally(() => { if (!controller.signal.aborted) setCsatLoading(false); });
    return () => controller.abort();
  }, [periodParams, refreshVersion]);

  const maximum = useMemo(
    () => Math.max(...(data?.workload.map((item) => item.total) ?? [1]), 1),
    [data],
  );

  const workloadSummary = useMemo(() => {
    const rows = data?.workload ?? [];
    const tickets = rows.reduce((sum, item) => sum + item.tickets, 0);
    const workItems = rows.reduce((sum, item) => sum + item.workItems, 0);
    const total = tickets + workItems;
    return {
      tickets, workItems, total,
      average: rows.length ? Number((total / rows.length).toFixed(1)) : 0,
    };
  }, [data]);

  const cards: Array<[DetailKind, string, number, string]> = data
    ? [
        ["backlog", "Backlog atual", data.indicators.openTickets, "Atendimentos abertos do escopo cooperativas."],
        ["critical", "Críticos", data.indicators.criticalTickets, "Atendimentos críticos em aberto."],
        ["stale", "Sem atualização 72h", data.indicators.staleTickets, "Tickets cujo lastUpdate do Movidesk não é atualizado há pelo menos 72 horas."],
        ["overdue", "Prazos vencidos", data.indicators.overdueTickets, "Atendimentos abertos com prazo já ultrapassado."],
        ["dueSoon", "Vencem em 7 dias", data.indicators.dueSoon, "Itens com prazo nos próximos sete dias."],
        ["blocked", "Itens bloqueados", data.indicators.blockedItems, "Tarefas Azure bloqueadas no escopo da operação."],
        ["unassigned", "Sem responsável", data.indicators.unassignedItems, "Tarefas sem responsável identificado."],
      ]
    : [];

  function openSlaRows(title:string, ids:number[]) {
    if (!slaDevelopment) return;
    const idSet=new Set(ids);
    setSlaDetail({ title, rows:slaDevelopment.rows.filter((row)=>idSet.has(row.movideskId)) });
  }

  function closeCsatDetails() {
    csatDetailRequest.current?.abort();
    setCsatDetailTitle("");
    setCsatDetail(null);
    setCsatDetailError("");
    setCsatDetailLoading(false);
  }

  async function openCsatDetails(title: string, params: Record<string, string | number>) {
    csatDetailRequest.current?.abort();
    const controller = new AbortController();
    csatDetailRequest.current = controller;
    const { signal } = controller;
    setCsatDetailTitle(title);
    setCsatDetail(null);
    setCsatDetailError("");
    setCsatDetailLoading(true);
    try {
      const response = await api.get<CsatDetail>("/coordination/csat/details", { params: { ...periodParams, ...params }, signal });
      if (!signal.aborted) setCsatDetail(response.data);
    } catch (error) {
      if (!signal.aborted) setCsatDetailError(getApiErrorMessage(error, "Não foi possível carregar as avaliações deste período."));
    } finally {
      if (!signal.aborted) setCsatDetailLoading(false);
    }
  }

  function closeDetails() {
    detailRequest.current?.abort();
    setDetailTitle("");
    setDetails(null);
    setDetailError("");
    setDetailLoading(false);
  }

  async function openDetails(kind: DetailKind, title: string, analyst?: string, serviceModule?: string, serviceClient?: string, serviceName?: string) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    const { signal } = controller;
    setDetailTitle(title);
    setDetails(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const response = await api.get<DetailData>("/coordination/details", {
        params: { kind, analyst, serviceModule, serviceClient, serviceName, ...periodParams, serviceDays: periodParams.days, limit: 500 },
        signal,
      });
      if (!signal.aborted) setDetails(response.data);
    } catch (error) {
      if (!signal.aborted) setDetailError(getApiErrorMessage(error, "Não foi possível carregar este recorte."));
    } finally {
      if (!signal.aborted) setDetailLoading(false);
    }
  }


  return (
    <Box sx={{ pb: 4 }}>
      <PageHeader
        eyebrow="Coordenação"
        title="Central da Coordenação"
        description="Prioridades, capacidade, qualidade e desenvolvimento da operação em uma visão executiva."
        meta={data ? `Coordenação: ${data.scope.coordinator} · ${data.scope.analysts.length} analistas · ${data.scope.clients.length} clientes · Atualizado ${new Date(data.generatedAt).toLocaleTimeString("pt-BR")}` : undefined}
      />

      <Stack spacing={2.25} sx={{ minWidth: 0 }}>
        <CoordinationFilters applied={filters} onApply={applyFilters} />
        <ClientExecutiveReportPanel filters={filters} />

        <ExecutiveSection
          title="Cockpit da coordenação"
          subtitle="Carteira SIMER e analistas do escopo operacional"
          icon={<GroupsOutlined />}
          accent={aliareColors.info}
          compact
        >
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button size="small" variant="outlined" onClick={() => navigate("/atencao")}>Riscos</Button>
            <Button size="small" variant="outlined" onClick={() => navigate("/qualidade-dados")}>Pendências</Button>
            <Button size="small" variant="outlined" onClick={() => navigate("/desempenho")}>Desempenho</Button>
            <Button size="small" variant="outlined" onClick={() => navigate("/lideranca-tecnica")}>Liderança</Button>
          </Stack>
        </ExecutiveSection>
        {error && <Alert severity="error">{error}</Alert>}
        {integrationHealth && <ExecutiveSection
          title="Saúde das integrações"
          subtitle="Cobertura das fontes que alimentam os indicadores"
          accent={aliareColors.info}
          action={<Button size="small" variant="outlined" onClick={() => setIntegrationDrawerOpen(true)}>Ver detalhes</Button>}
        >
          <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mb: 1.5 }}>
            <Chip size="small" variant="outlined" label={integrationHealth.taskLinkCoveragePct.toLocaleString("pt-BR") + "% com Task vinculada"} />
            <Chip size="small" variant="outlined" label={integrationHealth.serviceCoveragePct.toLocaleString("pt-BR") + "% com serviço"} />
            <Chip size="small" variant="outlined" label={integrationHealth.causeCoveragePct.toLocaleString("pt-BR") + "% com causa"} />
            <Chip size="small" variant="outlined" label={integrationHealth.businessAreaCoveragePct.toLocaleString("pt-BR") + "% com área de negócio"} />
          </Stack>
          <KpiGrid sx={fiveCardGridSx}>
            <KpiCard density="compact" title="Tickets" value={integrationHealth.tickets} subtitle="Movidesk" info="Tickets dos clientes da carteira SIMER abertos no período." accent={aliareColors.info} onClick={() => { setIntegrationDetailKey("tickets"); setIntegrationDrawerOpen(true); }} />
            <KpiCard density="compact" title="Vínculos Task" value={integrationHealth.linkedTasks} subtitle="Movidesk → Azure" info="Tickets com número de Task relacionado." accent={aliareColors.green} onClick={() => { setIntegrationDetailKey("links"); setIntegrationDrawerOpen(true); }} />
            <KpiCard density="compact" title="Work Items" value={integrationHealth.azureItems} subtitle="Azure DevOps" info="Itens Azure vinculados aos tickets abertos no período." accent={aliareColors.info} onClick={() => { setIntegrationDetailKey("azure"); setIntegrationDrawerOpen(true); }} />
            <KpiCard density="compact" title="CSAT" value={integrationHealth.csatResponses} subtitle="Respostas de tickets do período" info="Respostas de 1 a 5 recebidas no período para tickets também abertos no recorte." accent={aliareColors.warning} onClick={() => { setIntegrationDrawerOpen(false); void openCsatDetails("CSAT · Tickets abertos no período", { openedInPeriod: "true" }); }} />
            <KpiCard density="compact" title="Serviços" value={integrationHealth.catalogServices} subtitle="Catálogo ativo" info="Serviços ativos no catálogo Movidesk. O detalhamento mostra o uso no período aplicado." accent={aliareColors.green} onClick={() => { setIntegrationDetailKey("services"); setIntegrationDrawerOpen(true); }} />
          </KpiGrid>
        </ExecutiveSection>}
        <ExecutiveSection
          title="SLA × OLA · Suporte e Desenvolvimento"
          subtitle="Carteira SIMER · Ticket Movidesk → abertura da Task → conclusão no Azure"
          accent={aliareColors.green}
          action={<Button size="small" variant="outlined" startIcon={<InfoOutlined />} onClick={() => setSlaInfoDrawerOpen(true)}>Metodologia</Button>}
        >
          {slaLoading ? <LinearProgress aria-label="Carregando análise SLA × OLA" sx={{ borderRadius: 2 }} /> : slaDevelopment ? (
            <Stack spacing={2}>
              {slaDevelopment.health && slaDevelopment.rows.length > 0 && <ExecutiveSection
                title="Saúde SLA × OLA"
                subtitle="Composição do índice de saúde"
                action={<Chip size="small"
                  color={slaDevelopment.health.status === "stable" ? "success" : slaDevelopment.health.status === "attention" ? "warning" : "error"}
                  label={slaDevelopment.health.score.toLocaleString("pt-BR") + "% · " + ({ stable: "Estável", attention: "Atenção", critical: "Crítico" } as const)[slaDevelopment.health.status]} />}
                accent={aliareColors.green} compact
              >
                <KpiGrid sx={fourCardGridSx}>
                  {slaDevelopment.health.components.map(component => <KpiCard key={component.key} density="compact"
                    title={component.label} value={component.score.toLocaleString("pt-BR") + "%"} subtitle={component.detail}
                    info={component.weight + "% de peso no índice. " + (slaDevelopment.health?.formula ?? "")}
                    progress={component.score} onClick={() => setSlaComponentDetail(component)} />)}
                </KpiGrid>
                {slaDevelopment.health.alerts.length > 0 && <Stack spacing={.75} sx={{ mt: 1.5 }}>
                  {slaDevelopment.health.alerts.map((alert, index) => <Alert key={index} severity={alert.severity} variant="outlined">
                    <Typography sx={{ fontWeight: 800 }}>{alert.title}</Typography>
                    <Typography variant="body2">{alert.detail}</Typography>
                  </Alert>)}
                </Stack>}
              </ExecutiveSection>}
              {slaDevelopment.dataQuality.bugsInPeriod > 0 && <Alert
                severity={slaDevelopment.dataQuality.linked < slaDevelopment.dataQuality.bugsInPeriod ? "warning" : "success"} variant="outlined">
                Cobertura: {slaDevelopment.dataQuality.linked}/{slaDevelopment.dataQuality.bugsInPeriod} correções vinculadas.
                Sem Azure: {slaDevelopment.dataQuality.missingAzure} · sem abertura da Task: {slaDevelopment.dataQuality.missingTaskCreatedAt} · sem prioridade: {slaDevelopment.dataQuality.missingPriority} · linha temporal inválida: {slaDevelopment.dataQuality.invalidTimeline ?? 0}.
              </Alert>}
              <KpiGrid sx={fiveCardGridSx}>
                <KpiCard density="compact" title="OLA Suporte" value={rateLabel(slaDevelopment.summary.supportWithinOla, slaDevelopment.summary.bugsWithTask)}
                  subtitle={formatHours(slaDevelopment.summary.avgSupportMinutes) + " em média"} info="Da abertura do ticket até a abertura da Task."
                  accent={aliareColors.info} onClick={() => openSlaRows("OLA Suporte · itens fora da meta", slaDevelopment.rows.filter(row => row.supportPct > 100).map(row => row.movideskId))} />
                <KpiCard density="compact" title="OLA Desenvolvimento" value={rateLabel(slaDevelopment.summary.factoryWithinOla, slaDevelopment.summary.bugsWithTask)}
                  subtitle={formatHours(slaDevelopment.summary.avgFactoryMinutes) + " em média"}
                  info="Da abertura da Task até a conclusão. Em Tasks abertas, mede o consumo até o fim do recorte."
                  accent={aliareColors.green} onClick={() => openSlaRows("OLA Desenvolvimento · itens fora da meta", slaDevelopment.rows.filter(row => (row.factoryPct ?? 0) > 100).map(row => row.movideskId))} />
                <KpiCard density="compact" title="SLA concluídos" value={rateLabel(slaDevelopment.summary.totalWithinSla, slaDevelopment.summary.concluded)}
                  subtitle={slaDevelopment.summary.concluded + " concluída(s) · " + formatHours(slaDevelopment.summary.avgTotalMinutes) + " em média"}
                  info="SLA final calculado para correções com Task concluída." accent={aliareColors.warning}
                  onClick={() => openSlaRows("SLA · Tasks concluídas", slaDevelopment.rows.filter(row => row.taskConcludedAt).map(row => row.movideskId))} />
                <KpiCard density="compact" title="Em desenvolvimento" value={slaDevelopment.summary.openDevelopment}
                  subtitle={(slaDevelopment.summary.openFactoryOverOla ?? 0) + " acima do OLA"}
                  info="Correções com Task ainda aberta." accent={aliareColors.purple}
                  onClick={() => openSlaRows("Em desenvolvimento · Tasks abertas", slaDevelopment.rows.filter(row => !/(conclu|closed|done|resolved)/i.test(row.taskState ?? "")).map(row => row.movideskId))} />
                <KpiCard density="compact" title="Fora da meta" value={slaDevelopment.outliers.total}
                  subtitle={slaDevelopment.outliers.support + " suporte · " + slaDevelopment.outliers.factory + " desenvolvimento"}
                  info="Itens que ultrapassaram pelo menos uma meta operacional, incluindo Tasks abertas." accent={aliareColors.error}
                  onClick={() => openSlaRows("Fora da meta · SLA × OLA", slaDevelopment.outliers.top.map(row => row.movideskId))} />
              </KpiGrid>
              <CoordinationSlaTrend rows={slaDevelopment.rows} monthly={slaDevelopment.monthly}
                startDate={startDate} endDate={endDate} onInspect={openSlaRows} />
              <Box sx={{
                display: "grid", gap: 1.5,
                gridTemplateColumns: { xs: "minmax(0,1fr)", lg: "repeat(3,minmax(0,1fr))" },
                alignItems: "start",
              }}>
                <ExecutiveSection title="Cumprimento por prioridade" accent={aliareColors.info} compact>
                  <TableContainer>
                    <Table size="small" aria-label="Cumprimento por prioridade" sx={{ "& .MuiTableCell-root": { px: .75 } }}>
                      <TableHead><TableRow>
                        <TableCell>Prioridade</TableCell><TableCell align="right">Casos</TableCell>
                        <TableCell align="right">Suporte</TableCell><TableCell align="right">Desenv.</TableCell>
                        <TableCell align="right">SLA</TableCell>
                      </TableRow></TableHead>
                      <TableBody>{slaDevelopment.byPriority.map(item => <TableRow key={item.priority} hover>
                        <TableCell><Button size="small" disabled={!item.total}
                          onClick={() => openSlaRows("SLA × OLA · " + item.priority, item.rows)}
                          sx={{ minWidth: 0 }}>{item.priority}</Button></TableCell>
                        <TableCell align="right">{item.total}</TableCell>
                        <TableCell align="right">{rateLabel(item.supportWithinOla, item.total)}</TableCell>
                        <TableCell align="right">{rateLabel(item.factoryWithinOla, item.total)}</TableCell>
                        <TableCell align="right">{rateLabel(item.totalWithinSla, item.concluded)}</TableCell>
                      </TableRow>)}</TableBody>
                    </Table>
                  </TableContainer>
                </ExecutiveSection>
                {[
                  { title: "SLA por analista", items: slaDevelopment.owners.map(item => ({ name: item.owner, ...item })) },
                  { title: "SLA por cliente", items: slaDevelopment.clients.map(item => ({ name: item.client, ...item })) },
                ].map(group => <ExecutiveSection key={group.title} title={group.title} accent={aliareColors.green} compact>
                  {group.items.length ? <Stack spacing={.5}>
                    {group.items.slice(0, 8).map(item => <Button key={item.name} fullWidth
                      onClick={() => openSlaRows(group.title + " · " + item.name, item.rows)} sx={rankingRowSx}>
                      <Box sx={{ width: "100%", minWidth: 0 }}>
                        <Stack direction="row" sx={{ justifyContent: "space-between", gap: .75 }}>
                          <Typography variant="body2" noWrap title={item.name} sx={{ fontWeight: 750 }}>{item.name}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                            {item.total} · {rateLabel(item.totalWithinSla, item.concluded)}
                          </Typography>
                        </Stack>
                        {item.concluded > 0 && <LinearProgress variant="determinate" value={rate(item.totalWithinSla, item.concluded)}
                          sx={{ mt: .5, height: 5, borderRadius: 4 }} />}
                      </Box>
                    </Button>)}
                  </Stack> : <Typography variant="body2" color="text.secondary">Sem medições no recorte.</Typography>}
                </ExecutiveSection>)}
              </Box>
              <Typography variant="caption" color="text.secondary">
                Horas úteis conforme calendário {slaDevelopment.rule.schedule}. A metodologia detalha os marcos e a base de cada etapa.
              </Typography>
            </Stack>
          ) : <Alert severity="error">{slaError || "Não foi possível carregar a análise SLA × OLA."}</Alert>}
        </ExecutiveSection>
        <ExecutiveSection
          title="CSAT · Experiência do atendimento"
          subtitle={csat && !csat.period?.end
            ? "Respostas do Movidesk · últimos " + csat.periodDays + " dias do servidor"
            : "Pesquisa de Satisfação Movidesk · data da resposta"}
          accent={aliareColors.info}
        >
              {csatLoading ? <LinearProgress sx={{ borderRadius: 2 }} /> : csat ? (
                <Stack spacing={1.5}>
                  <KpiGrid sx={fourCardGridSx}>
                    <KpiCard title="CSAT médio" value={csat.summary.responses ? csat.summary.average.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "—"} subtitle="escala da pesquisa Movidesk" info="Média das notas respondidas no período. Clique para detalhar." accent={aliareColors.green} onClick={()=>void openCsatDetails("CSAT · Todas as avaliações",{})} />
                    <KpiCard title="Avaliações 4–5" value={csat.summary.responses ? `${csat.summary.positivePct}%` : "—"} subtitle="respostas positivas" info="Percentual de respostas com nota 4 ou 5." accent={aliareColors.info} onClick={()=>void openCsatDetails("CSAT · Avaliações positivas",{minValue:4})} />
                    <KpiCard title="Respostas" value={csat.summary.responses} subtitle={`${csat.summary.comments} com comentário`} info="Pesquisas vinculadas a tickets do escopo SIMER. Clique para detalhar." accent={aliareColors.warning} onClick={()=>void openCsatDetails("CSAT · Respostas",{})} />
                    <KpiCard title="Comentários" value={csat.summary.comments} subtitle="feedback qualitativo" info="Respostas que possuem comentário textual do cliente. Clique para detalhar." accent={aliareColors.purple} onClick={()=>void openCsatDetails("CSAT · Comentários",{commentsOnly:"true"})} />
                  </KpiGrid>
                  {csat.summary.responses > 0 && <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "minmax(0, 1fr) minmax(0, 1fr)" }, gap: 1.5, alignItems: "stretch" }}>
                    <Box sx={{ ...analyticalPanelSx, p: 1.75, minWidth: 0, display: "flex", flexDirection: "column" }}>
                      <Stack direction="row" sx={{alignItems:"flex-start",justifyContent:"space-between",gap:1,mb:.25}}>
                        <Box><Typography sx={{fontWeight:900,fontSize:"1rem"}}>Distribuição das notas</Typography><Typography variant="caption" color="text.secondary">Escala CSAT 1–5 · respostas vinculadas à carteira SIMER</Typography><Stack direction="row" spacing={.6} sx={{mt:.8,flexWrap:"wrap"}}><Chip size="small" color="primary" variant="outlined" label={`${csat.summary.responses} respostas`}/><Chip size="small" variant="outlined" label={`Média ${csat.summary.average.toLocaleString("pt-BR",{maximumFractionDigits:2})}`}/></Stack></Box>
                        <Tooltip title="Quantidade de respostas da Pesquisa de Satisfação Movidesk em cada nota da escala 1–5."><InfoOutlined sx={{fontSize:17,color:"text.secondary",mt:.25}}/></Tooltip>
                      </Stack>
                      <Box sx={{ flex: 1, minHeight: 260, mt: 1 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={csat.distribution} margin={{ top: 12, right: 12, left: -12, bottom: 4 }}>
                            <CartesianGrid vertical={false} stroke={theme.palette.divider} strokeDasharray="3 3" opacity={.55} /><XAxis dataKey="value" axisLine={false} tickLine={false} tick={{fill:theme.palette.text.secondary}} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{fill:theme.palette.text.secondary}} /><ChartTooltip contentStyle={{borderRadius:12,border:`1px solid ${theme.palette.divider}`,backgroundColor:theme.palette.background.paper,color:theme.palette.text.primary}} cursor={{fill:theme.palette.action.hover}} />
                            <Bar dataKey="count" name="Respostas" radius={[7,7,0,0]} maxBarSize={72} cursor="pointer" onClick={(_, index)=>{const score=csat.distribution[index]?.value;if(score)void openCsatDetails(`CSAT · Nota ${score}`,{value:score})}}>{csat.distribution.map((item,index)=><Cell key={item.value} fill={chartColors[index % chartColors.length]}/>)}</Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </Box>
                    </Box>
                    <Box sx={{ ...analyticalPanelSx, p: 1.75, minWidth: 0, display: "flex", flexDirection: "column" }}>
                      <Stack direction="row" sx={{alignItems:"flex-start",justifyContent:"space-between",gap:1,mb:1}}>
                        <Box><Typography sx={{fontWeight:900,fontSize:"1rem"}}>CSAT por analista</Typography><Typography variant="caption" color="text.secondary">Equipe oficial de Suporte e Sustentação · clique para detalhar</Typography><Stack direction="row" spacing={.6} sx={{mt:.8,flexWrap:"wrap"}}><Chip size="small" color="primary" variant="outlined" label={`${csat.byAnalyst.filter(item=>data?.scope.analysts.some(analyst=>analyst.localeCompare(item.name,"pt-BR",{sensitivity:"base"})===0)).length} analistas`}/><Chip size="small" variant="outlined" label="Média · respostas · positivas"/></Stack></Box>
                        <Tooltip title="Média e quantidade de avaliações por analista da operação SIMER. Pessoas fora da equipe oficial não compõem este ranking."><InfoOutlined sx={{fontSize:17,color:"text.secondary",mt:.25}}/></Tooltip>
                      </Stack>
                      <Stack spacing={.35} sx={{ flex: 1 }}>
                        {csat.byAnalyst.filter((item) => data?.scope.analysts.some((analyst) => analyst.localeCompare(item.name, "pt-BR", { sensitivity: "base" }) === 0)).slice(0,8).map((item,index) => <Stack key={`${item.name}-${index}`} direction="row" spacing={1} role="button" tabIndex={0} onClick={()=>void openCsatDetails(`CSAT · ${item.name}`,{analyst:item.name})} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" ")void openCsatDetails(`CSAT · ${item.name}`,{analyst:item.name})}} sx={{alignItems:"center",cursor:"pointer",borderRadius:2,px:1,py:1,mx:-1,border:"1px solid",borderColor:"divider",backgroundColor:"background.paper",transition:"transform .15s ease, border-color .15s ease, background-color .15s ease","&:hover":{bgcolor:"action.hover",borderColor:"primary.main",transform:"translateX(2px)"},"&:focus-visible":{outline:"2px solid",outlineColor:"primary.main"}}}>
                          <Typography variant="body2" sx={{ flex:1, minWidth:0, fontWeight:650, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.name}</Typography>
                          <Typography variant="caption" color="text.secondary" sx={{whiteSpace:"nowrap"}}>{item.responses} resp.</Typography>
                          <Chip size="small" variant="outlined" label={`${item.average.toLocaleString("pt-BR",{maximumFractionDigits:2})} · ${item.positivePct}%`} sx={{minWidth:92,fontWeight:750}} />
                        </Stack>)}
                      </Stack>
                    </Box>
                  </Box>}
                  {!csat.summary.responses && <Alert severity="info" variant="outlined">Ainda não há respostas CSAT sincronizadas para os tickets SIMER deste período. Execute a sincronização de Catálogo + CSAT em Dados e Sincronizações.</Alert>}
                </Stack>
              ) : <Alert severity="warning">Não foi possível carregar o CSAT.</Alert>}
        </ExecutiveSection>

          {(loading || error) && !data ? (
            <AsyncState
              status={loading ? "loading" : "error"}
              data={data}
              error={error}
              onRetry={() => void load()}
              loading={<ContentState kind="loading" title="Carregando Central da Coordenação" description="Consolidando atendimentos, tarefas e métricas do período." minHeight={240} />}
            >
              {() => null}
            </AsyncState>
          ) : !data ? (
            <ContentState kind="empty" title="Nenhum dado disponível" description="Não há informações para apresentar neste momento." onEmptyAction={() => void load()} emptyActionLabel="Recarregar" />
          ) : (
            <Stack spacing={2}>
              <Card variant="outlined" sx={{ ...analyticalPanelSx, borderColor: data.intelligence.health === "critical" ? "error.light" : data.intelligence.health === "attention" ? "warning.light" : "success.light" }}>
                <CardContent>
                  <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { lg: "center" }, mb: 1.5 }}>
                    <Box>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        <RadarOutlined sx={{ color: data.intelligence.health === "critical" ? "error.main" : data.intelligence.health === "attention" ? "warning.main" : "success.main" }} />
                        <Typography variant="h6" sx={{ fontWeight: 900 }}>Prioridades de atuação</Typography>
                        <Chip
                          size="small"
                          label={data.intelligence.health === "critical" ? "Ação imediata" : data.intelligence.health === "attention" ? "Requer atenção" : "Operação estável"}
                          color={data.intelligence.health === "critical" ? "error" : data.intelligence.health === "attention" ? "warning" : "success"}
                          variant="outlined"
                        />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: .4 }}>
                        Leitura automática dos sinais operacionais para orientar a atuação da coordenação.
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                      <Chip size="small" label={`Carga mediana: ${data.intelligence.medianLoad}`} variant="outlined" />
                      <Chip size="small" label={`${data.intelligence.overloadedAnalysts.length} analista(s) acima da faixa`} variant="outlined" />
                    </Stack>
                  </Stack>

                  {data.intelligence.priorities.length ? (
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2,minmax(0,1fr))", xl: "repeat(3,minmax(0,1fr))" }, gap: 1 }}>
                      {data.intelligence.priorities.map((priority) => (
                        <Button
                          key={priority.key}
                          onClick={() => void openDetails(priority.kind, priority.title)}
                          sx={{
                            justifyContent: "flex-start",
                            textAlign: "left",
                            textTransform: "none",
                            p: 1.25,
                            border: "1px solid",
                            borderColor: priority.severity === "critical" ? "error.light" : priority.severity === "high" ? "warning.light" : "divider",
                            borderRadius: 2,
                            bgcolor: priority.severity === "critical"
                              ? (theme.palette.mode === "dark" ? "rgba(239,68,68,.07)" : "rgba(239,68,68,.035)")
                              : "transparent",
                          }}
                        >
                          <Box sx={{ width: "100%" }}>
                            <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "center" }}>
                              <Typography sx={{ fontWeight: 850, color: "text.primary" }}>{priority.title}</Typography>
                              <Chip size="small" label={priority.count} color={priority.severity === "critical" ? "error" : priority.severity === "high" ? "warning" : "default"} />
                            </Stack>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .6, lineHeight: 1.35 }}>{priority.description}</Typography>
                            <Typography variant="caption" sx={{ display: "block", mt: .65, color: "primary.main", fontWeight: 750 }}>{priority.action}</Typography>
                          </Box>
                        </Button>
                      ))}
                    </Box>
                  ) : <Alert severity="success">Nenhum sinal prioritário foi identificado no momento.</Alert>}

                  {data.intelligence.overloadedAnalysts.length > 0 && (
                    <Alert severity="warning" sx={{ mt: 1.25 }}>
                      Carga acima da faixa: {data.intelligence.overloadedAnalysts.map((item) => `${item.analyst} (${item.total})`).join(" · ")}. Avalie redistribuição considerando complexidade e contexto, não apenas quantidade.
                    </Alert>
                  )}
                </CardContent>
              </Card>

              <ExecutiveSection title="Indicadores principais" accent={aliareColors.info} compact>
              <KpiGrid sx={mainCardGridSx}>
                {cards.map(([kind, label, value, info]) => (
                  <KpiCard
                    key={label}
                    density="compact"
                    title={label}
                    value={value}
                    subtitle={periodLabel}
                    info={info}
                    onClick={() => void openDetails(kind, label)}
                    accent={
                      label === "Críticos" || label === "Sem atualização 72h"
                        ? aliareColors.error
                        : label === "Vencem em 7 dias"
                          ? aliareColors.warning
                          : aliareColors.info
                    }
                  />
                ))}
              </KpiGrid>
              </ExecutiveSection>

              <Card variant="outlined" sx={analyticalPanelSx}>
                <CardContent>
                  <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { lg: "center" }, mb: 1.5 }}>
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 850 }}>Qualidade da classificação por Serviço · 2º nível</Typography>
                      <Typography variant="body2" color="text.secondary">Atendimentos abertos da equipe SIMER classificados pelo Serviço de 2º nível sincronizado do Movidesk.</Typography>
                    </Box>
                    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
                      <Chip label={`${data.serviceAnalytics.classificationRate}% específicos`} color={data.serviceAnalytics.classificationRate >= 90 ? "success" : data.serviceAnalytics.classificationRate >= 75 ? "warning" : "error"} variant="outlined" />
                      <Chip label={`${data.serviceAnalytics.catalogSize} serviços conhecidos`} variant="outlined" />
                      <Chip label="Escopo: carteira SIMER + equipe oficial" variant="outlined" />
                    </Stack>
                  </Stack>
                  <KpiGrid sx={{ ...fourCardGridSx, mb: 2 }}>
                    <KpiCard title="Com serviço específico" value={data.serviceAnalytics.specificServices} subtitle="Atendimentos abertos · clique para ver serviços" info="Tickets da equipe com Serviço de 2º nível informado no Movidesk. O 1º nível é apenas agrupador e o 3º nível permanece disponível no detalhamento." onClick={() => void openDetails("service", "Atendimentos com serviço específico")} accent={aliareColors.green} />
                    <KpiCard title="Sem serviço" value={data.serviceAnalytics.withoutService} subtitle="Requer classificação" info="Atendimentos da equipe sem Serviço de 2º nível informado." onClick={() => navigate("/qualidade-dados?issue=withoutService")} accent={aliareColors.error} />
                    <KpiCard title="SIMER genérico" value={data.serviceAnalytics.genericService} subtitle="Requer revisão" info="Tickets cujo Serviço de 2º nível ainda é genérico (por exemplo SIMER), exigindo refinamento da classificação." onClick={() => navigate("/qualidade-dados?issue=genericSimerService")} accent={aliareColors.warning} />
                    <KpiCard title="Possível incorreto" value={data.serviceAnalytics.suspectedMismatch} subtitle="Sugestão assistiva" info="No escopo da equipe, o Serviço informado diverge de uma sugestão assistiva com evidência suficiente. Exige validação humana." onClick={() => navigate("/qualidade-dados?issue=suspectedServiceMismatch")} accent={aliareColors.info} />
                  </KpiGrid>
                  {data.serviceAnalytics.genericService > 0 && <Alert severity="warning" sx={{mb:1.5}}><strong>{data.serviceAnalytics.genericService}</strong> atendimento(s) estão apenas em níveis genéricos do SIMER e foram retirados do ranking abaixo para não distorcer a leitura das rotinas específicas. Use o card “SIMER genérico” para revisar esses casos.</Alert>}
                  {data.serviceAnalytics.ranking.length ? (
                    <Box sx={{ width: "100%", height: Math.max(210, Math.min(360, data.serviceAnalytics.ranking.length * 38 + 28)) }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.serviceAnalytics.ranking} layout="vertical" margin={{ top: 4, right: 52, left: 8, bottom: 4 }}>
                          <CartesianGrid stroke={theme.palette.divider} strokeDasharray="4 4" horizontal={false} opacity={0.55} />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: theme.palette.text.secondary }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="service" width={210} tick={{ fontSize: 10, fill: theme.palette.text.secondary }} axisLine={false} tickLine={false} tickFormatter={(value: string) => { const label = value.split("»").at(-1)?.trim() ?? value; return label.length > 28 ? `${label.slice(0, 27)}…` : label; }} />
                          <ChartTooltip contentStyle={{ borderRadius: 12, border: `1px solid ${theme.palette.divider}`, backgroundColor: theme.palette.background.paper, color: theme.palette.text.primary, boxShadow: "0 14px 36px rgba(0,0,0,.24)" }} wrapperStyle={{ outline: "none" }} cursor={{ fill: theme.palette.action.hover }} formatter={(value) => [value, "Atendimentos"]} labelFormatter={(value) => String(value)} />
                          <Bar dataKey="count" name="Atendimentos" radius={[0, 6, 6, 0]} maxBarSize={28} label={{position:"right",fill:theme.palette.text.secondary,fontSize:11,fontWeight:800}} cursor="pointer" onClick={(_, index) => { const service = data.serviceAnalytics.ranking[index]?.service; if (service) void openDetails("service", `Serviço · ${service.split("»").at(-1)?.trim() ?? service}`, undefined, undefined, undefined, service); }}>{data.serviceAnalytics.ranking.map((item,index)=><Cell key={`${item.service}-${index}`} fill={chartColors[index % chartColors.length]}/>)}</Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </Box>
                  ) : <Alert severity="info">Ainda não há Serviços suficientes no histórico sincronizado para montar o ranking.</Alert>}

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "repeat(2,minmax(0,1fr))" }, gap: 1.5, mt: 2 }}>
                    <Box sx={{ ...analyticalPanelSx, p: 1.75 }}>
                      <Stack direction="row" sx={{justifyContent:"space-between",alignItems:"flex-start",mb:1}}>
                        <Box><Typography sx={{ fontWeight: 850 }}>Qualidade da classificação · 3º nível</Typography><Typography variant="caption" color="text.secondary">Cobertura das rotinas detalhadas do Serviço no Movidesk.</Typography></Box>
                        <Chip size="small" label={`${data.serviceAnalytics.thirdLevel.rate}% classificados`} color={data.serviceAnalytics.thirdLevel.rate >= 90 ? "success" : data.serviceAnalytics.thirdLevel.rate >= 75 ? "warning" : "error"} variant="outlined"/>
                      </Stack>
                      <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",sm:"180px minmax(0,1fr)"},gap:1,alignItems:"center"}}>
                        <Box sx={{height:180,position:"relative"}}>
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart><Pie data={[{name:"Classificados",value:data.serviceAnalytics.thirdLevel.classified},{name:"Sem 3º nível",value:data.serviceAnalytics.thirdLevel.missing}]} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={3} stroke="none"><Cell fill={aliareColors.green}/><Cell fill={aliareColors.warning}/></Pie><ChartTooltip/><Legend verticalAlign="bottom" height={28}/></PieChart>
                          </ResponsiveContainer><Box sx={{position:"absolute",inset:0,display:"grid",placeItems:"center",pointerEvents:"none",pb:3}}><Box sx={{textAlign:"center"}}><Typography sx={{fontWeight:950,fontSize:20}}>{data.serviceAnalytics.thirdLevel.rate}%</Typography><Typography variant="caption" color="text.secondary">classificados</Typography></Box></Box>
                        </Box>
                        <Stack spacing={.55}>{data.serviceAnalytics.thirdLevel.ranking.slice(0,5).map((item,index)=><Button key={`${item.service}-${index}`} onClick={()=>void openDetails("serviceThirdLevel",`3º nível · ${item.service}`,undefined,undefined,undefined,item.service)} sx={{justifyContent:"space-between",textTransform:"none",color:"text.primary",px:.5,minWidth:0}}><Typography variant="body2" noWrap title={item.service} sx={{maxWidth:"75%"}}>{item.service}</Typography><Chip size="small" label={item.count} variant="outlined"/></Button>)}</Stack>
                      </Box>
                    </Box>
                    <Box sx={{ ...analyticalPanelSx, p: 1.75, minHeight:220 }}>
                      <Typography sx={{ fontWeight: 850 }}>Top Serviços · 3º nível</Typography>
                      <Typography variant="caption" color="text.secondary">Clique em uma barra para abrir os atendimentos classificados naquela rotina.</Typography>
                      <Box sx={{height:180,mt:1}}>
                        <ResponsiveContainer width="100%" height="100%"><BarChart data={data.serviceAnalytics.thirdLevel.ranking.slice(0,6)} layout="vertical" margin={{top:2,right:28,left:8,bottom:2}}><CartesianGrid horizontal={false} strokeDasharray="3 3"/><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false}/><YAxis type="category" dataKey="service" width={120} axisLine={false} tickLine={false} tickFormatter={(v:string)=>v.length>18?`${v.slice(0,17)}…`:v}/><ChartTooltip contentStyle={{borderRadius:12,border:`1px solid ${theme.palette.divider}`,backgroundColor:theme.palette.background.paper,color:theme.palette.text.primary}}/><Bar dataKey="count" radius={[0,6,6,0]} cursor="pointer" onClick={(_,index)=>{const service=data.serviceAnalytics.thirdLevel.ranking[index]?.service;if(service)void openDetails("serviceThirdLevel",`3º nível · ${service}`,undefined,undefined,undefined,service)}}>{data.serviceAnalytics.thirdLevel.ranking.slice(0,6).map((item,index)=><Cell key={`${item.service}-${index}`} fill={chartColors[index % chartColors.length]}/>)}</Bar></BarChart></ResponsiveContainer>
                      </Box>
                    </Box>
                  </Box>

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "repeat(3,minmax(0,1fr))" }, gap: 1.5, mt: 2 }}>
                    <Box sx={{ ...analyticalPanelSx, p: 1.75 }}>
                      <Typography sx={{ fontWeight: 850 }}>Módulos mais demandados</Typography>
                      <Typography variant="caption" color="text.secondary">Distribuição dos atendimentos abertos pelos módulos derivados do Serviço.</Typography>
                      <Stack spacing={.75} sx={{ mt: 1.25 }}>
                        {data.serviceAnalytics.moduleRanking.slice(0, 6).map((item,index) => (
                          <Button key={`${item.module}-${index}`} onClick={() => void openDetails("serviceModule", `Serviço · ${item.module}`, undefined, item.module)} sx={rankingRowSx}>
                            <Box sx={{width:26,height:26,borderRadius:"50%",display:"grid",placeItems:"center",flexShrink:0,fontSize:12,fontWeight:900,color:chartColors[index%chartColors.length],border:"1px solid currentColor",mr:1}}>{index+1}</Box>
                            <Box sx={{minWidth:0,flex:1,textAlign:"left"}}><Typography variant="body2" noWrap title={item.module} sx={{fontWeight:750}}>{item.module}</Typography><LinearProgress variant="determinate" value={clampPercent(data.serviceAnalytics.moduleRanking[0]?.count ? item.count/data.serviceAnalytics.moduleRanking[0].count*100 : 0)} sx={{height:5,borderRadius:5,mt:.55,"& .MuiLinearProgress-bar":{background:chartColors[index%chartColors.length]}}}/></Box>
                            <Chip size="small" label={item.count} variant="outlined" sx={{ml:1,fontWeight:850}} />
                          </Button>
                        ))}
                        {!data.serviceAnalytics.moduleRanking.length && <Typography variant="caption" color="text.secondary">Sem módulos classificados.</Typography>}
                      </Stack>
                    </Box>

                    <Box sx={{ ...analyticalPanelSx, p: 1.75 }}>
                      <Typography sx={{ fontWeight: 850 }}>Qualidade por cliente</Typography>
                      <Typography variant="caption" color="text.secondary">Clientes com maior quantidade de ausências, classificações genéricas ou divergências sugeridas.</Typography>
                      <Stack spacing={.75} sx={{ mt: 1.25 }}>
                        {data.serviceAnalytics.clientQuality.slice(0, 6).map((item,index) => (
                          <Button key={item.client} onClick={() => void openDetails("serviceClient", `Serviços · ${item.client}`, undefined, undefined, item.client)} sx={rankingRowSx}>
                            <Box sx={{width:26,height:26,borderRadius:"50%",display:"grid",placeItems:"center",flexShrink:0,fontSize:12,fontWeight:900,color:chartColors[index%chartColors.length],border:"1px solid currentColor",mr:1}}>{index+1}</Box>
                            <Box sx={{ minWidth: 0, flex:1, textAlign: "left" }}><Typography variant="body2" noWrap title={item.client} sx={{fontWeight:750}}>{item.client}</Typography><Typography variant="caption" color="text.secondary">{item.issues} revisão(ões) de {item.total}</Typography><LinearProgress variant="determinate" value={clampPercent(item.rate)} sx={{height:5,borderRadius:5,mt:.45}}/></Box>
                            <Chip size="small" label={`${item.rate}%`} color={item.rate >= 90 ? "success" : item.rate >= 75 ? "warning" : "error"} variant="outlined" sx={{ml:1,fontWeight:850}} />
                          </Button>
                        ))}
                      </Stack>
                    </Box>

                    <Box sx={{ ...analyticalPanelSx, p: 1.75 }}>
                      <Typography sx={{ fontWeight: 850 }}>Qualidade por analista</Typography>
                      <Typography variant="caption" color="text.secondary">Indicador de apoio à revisão de classificação, sem avaliação individual automática.</Typography>
                      <Stack spacing={.75} sx={{ mt: 1.25 }}>
                        {data.serviceAnalytics.analystQuality.slice(0, 6).map((item,index) => (
                          <Button key={item.analyst} onClick={() => void openDetails("serviceAnalyst", `Serviços · ${item.analyst}`, item.analyst)} sx={rankingRowSx}>
                            <Box sx={{width:26,height:26,borderRadius:"50%",display:"grid",placeItems:"center",flexShrink:0,fontSize:12,fontWeight:900,color:chartColors[index%chartColors.length],border:"1px solid currentColor",mr:1}}>{index+1}</Box>
                            <Box sx={{ minWidth: 0, flex:1, textAlign: "left" }}><Typography variant="body2" noWrap title={item.analyst} sx={{fontWeight:750}}>{item.analyst}</Typography><Typography variant="caption" color="text.secondary">{item.issues} revisão(ões) de {item.total}</Typography><LinearProgress variant="determinate" value={clampPercent(item.rate)} sx={{height:5,borderRadius:5,mt:.45}}/></Box>
                            <Chip size="small" label={`${item.rate}%`} color={item.rate >= 90 ? "success" : item.rate >= 75 ? "warning" : "error"} variant="outlined" sx={{ml:1,fontWeight:850}} />
                          </Button>
                        ))}
                      </Stack>
                    </Box>
                  </Box>
                </CardContent>
              </Card>

              {capacity && <Card variant="outlined" sx={analyticalPanelSx}>
                <CardContent>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { md: "center" } }}>
                    <Box><Typography variant="h6" sx={{ fontWeight: 850 }}>Capacidade e horas registradas</Typography><Typography variant="body2" color="text.secondary">Apontamentos estruturados do Movidesk e horas úteis previstas no período.</Typography></Box>
                    <Button variant="outlined" onClick={() => navigate("/analistas")}>Abrir análise completa</Button>
                  </Stack>
                  {capacity.hasRegisteredTimeData === false && <Alert severity="warning" variant="outlined" sx={{mt:1.5}}>A API/snapshot atual não contém apontamentos de tempo utilizáveis para este período. As horas previstas são capacidade teórica; horas registradas não serão inferidas a partir de duração do ticket.</Alert>}
                  <KpiGrid sx={{mt: 1.5}}>
                    <KpiCard title="Horas previstas" value={`${capacity.expectedHours.toLocaleString("pt-BR")}h`} subtitle={`${capacity.businessDays} dias úteis · ${capacity.hoursPerDay}h/dia`} info="Capacidade teórica da equipe no período, antes de ajustes individuais por férias ou afastamentos." accent={aliareColors.info}/>
                    <KpiCard title="Horas registradas" value={`${capacity.registeredHours.toLocaleString("pt-BR")}h`} subtitle="Apontamentos estruturados Movidesk" info="Soma de accountedTime dos apontamentos estruturados já enriquecidos nos atendimentos da carteira SIMER." accent={aliareColors.green}/>
                    <KpiCard title="Cobertura de apontamento" value={capacity.coverageRate === null ? "—" : `${capacity.coverageRate.toLocaleString("pt-BR")}%`} subtitle="Registradas ÷ previstas" info="Indicador de cobertura de registro de tempo; não representa isoladamente produtividade ou desempenho." accent={aliareColors.warning}/>
                  </KpiGrid>
                  <Stack spacing={.5} sx={{ mt: 1.25 }}>{capacity.analysts.map((item) => <Button key={item.analyst} onClick={() => navigate(`/analistas?analyst=${encodeURIComponent(item.analyst)}`)} sx={{ justifyContent: "space-between", textTransform: "none", color: "text.primary", borderBottom: "1px solid", borderColor: "divider", borderRadius: 0 }}><Typography variant="body2" sx={{ fontWeight: 700 }}>{item.analyst}</Typography><Stack direction="row" spacing={1} sx={{ alignItems: "center" }}><Typography variant="caption" color="text.secondary">{item.registeredHours.toLocaleString("pt-BR")}h / {item.expectedHours.toLocaleString("pt-BR")}h</Typography><Chip size="small" variant="outlined" label={item.coverageRate === null ? "—" : `${item.coverageRate.toLocaleString("pt-BR")}%`} /></Stack></Button>)}</Stack>
                </CardContent>
              </Card>}

              <Card variant="outlined" sx={analyticalPanelSx}>
                <CardContent>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { md: "center" }, mb: 1.5 }}>
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 850 }}>Distribuição da carga operacional</Typography>
                      <Typography variant="body2" color="text.secondary">Backlog Movidesk + Work Items Azure atribuídos atualmente a cada analista · {periodLabel}.</Typography>
                    </Box>
                    <Stack direction="row" spacing={.75} useFlexGap sx={{flexWrap:"wrap"}}><Chip size="small" label={`${workloadSummary.total} itens`} variant="outlined" /><Chip size="small" label={`Média ${workloadSummary.average}/analista`} variant="outlined" /></Stack>
                  </Stack>
                  {data.workload.length ? <Box sx={{ width: "100%", height: Math.max(220, Math.min(420, data.workload.length * 38)) }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.workload} layout="vertical" margin={{ top: 6, right: 18, left: 8, bottom: 4 }}>
                        <CartesianGrid stroke={theme.palette.divider} strokeDasharray="4 4" horizontal={false} opacity={0.55} />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: theme.palette.text.secondary }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="analyst" width={104} tick={{ fontSize: 11, fill: theme.palette.text.secondary }} axisLine={false} tickLine={false} tickFormatter={(value:string)=>{const parts=value.trim().split(/\s+/);return parts.length>1?`${parts[0]} ${parts.at(-1)?.charAt(0)}.`:value}} />
                        <ChartTooltip contentStyle={{ borderRadius: 12, border: `1px solid ${theme.palette.divider}`, background: theme.palette.background.paper, boxShadow: "0 14px 36px rgba(0,0,0,.18)" }} cursor={{ fill: theme.palette.action.hover }} /><Legend iconType="circle" wrapperStyle={{fontSize:11,paddingTop:8}} />
                        <Bar dataKey="tickets" name="Tickets" stackId="load" fill={aliareColors.info} radius={[0, 0, 0, 0]} cursor="pointer" onClick={(_, index) => { const analyst = data.workload[index]?.analyst; if (analyst) void openDetails("analyst", `Carga de ${analyst}`, analyst); }} />
                        <Bar dataKey="workItems" name="Azure" stackId="load" fill={aliareColors.green} radius={[0, 6, 6, 0]} cursor="pointer" onClick={(_, index) => { const analyst = data.workload[index]?.analyst; if (analyst) void openDetails("analyst", `Carga de ${analyst}`, analyst); }} />
                      </BarChart>
                    </ResponsiveContainer>
                  </Box> : <Typography color="text.secondary">Nenhuma carga pendente localizada para os analistas da equipe.</Typography>}
                </CardContent>
              </Card>

              <Card variant="outlined" sx={analyticalPanelSx}>
                <CardContent>
                  <Stack
                    direction={{ xs: "column", md: "row" }}
                    spacing={1}
                    sx={{ justifyContent: "space-between", alignItems: { md: "center" }, mb: 2 }}
                  >
                    <Box>
                      <Typography variant="h6" sx={{ fontWeight: 850 }}>
                        Carga consolidada por analista
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Composição da carga por fonte, participação no backlog da equipe e acesso ao recorte individual.
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={.75}><Chip size="small" label={`${workloadSummary.tickets} tickets`} variant="outlined" /><Chip size="small" label={`${workloadSummary.workItems} Azure`} variant="outlined" /></Stack>
                  </Stack>

                  <Stack spacing={2}>
                    {data.workload.map((item) => (
                      <Box key={item.analyst} role="button" tabIndex={0}
                        onClick={() => void openDetails("analyst", `Carga de ${item.analyst}`, item.analyst)}
                        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") void openDetails("analyst", `Carga de ${item.analyst}`, item.analyst); }}
                        sx={{ p: 1, mx: -1, borderRadius: 1.5, cursor: "pointer", "&:hover": { bgcolor: "action.hover" }, "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" } }}>
                        <Stack
                          direction={{ xs: "column", sm: "row" }}
                          spacing={0.5}
                          sx={{ justifyContent: "space-between", mb: 0.6 }}
                        >
                          <Typography sx={{ fontWeight: 750 }}>{item.analyst}</Typography>
                          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                            <Typography variant="body2" color="text.secondary">
                              {item.tickets} tickets · {item.workItems} itens Azure
                            </Typography>
                            <Tooltip title="Clique para abrir o recorte operacional deste analista."><InfoOutlined sx={{ fontSize: 15, color: "text.secondary" }} /></Tooltip>
                          </Stack>
                        </Stack>
                        <Stack direction="row" spacing={1} sx={{alignItems:"center",mb:.7}}>
                          <Box sx={{flex:1,height:9,borderRadius:5,overflow:"hidden",display:"flex",bgcolor:"rgba(47,111,237,.08)"}}>
                            <Box sx={{width:`${item.total ? item.tickets/item.total*100 : 0}%`,bgcolor:aliareColors.info,transition:"width .2s ease"}} />
                            <Box sx={{width:`${item.total ? item.workItems/item.total*100 : 0}%`,bgcolor:aliareColors.green,transition:"width .2s ease"}} />
                          </Box>
                          <Typography variant="caption" sx={{minWidth:72,textAlign:"right",fontWeight:800}}>{workloadSummary.total ? (item.total/workloadSummary.total*100).toLocaleString("pt-BR",{maximumFractionDigits:1}) : 0}% da carga</Typography>
                        </Stack>
                        <LinearProgress variant="determinate" value={(item.total / maximum) * 100} sx={{height:3,borderRadius:3,bgcolor:"rgba(47,111,237,.06)","& .MuiLinearProgress-bar":{bgcolor:"text.disabled"}}} />
                      </Box>
                    ))}
                    {!data.workload.length && (
                      <Typography color="text.secondary">
                        Nenhuma carga pendente localizada para os analistas da equipe.
                      </Typography>
                    )}
                  </Stack>
                </CardContent>
              </Card>

            </Stack>
          )}
      </Stack>
      <Drawer anchor="right" open={integrationDrawerOpen} onClose={()=>setIntegrationDrawerOpen(false)} slotProps={{paper:{sx:detailDrawerPaperSx}}}>
        <DetailPanelHeader eyebrow="Observabilidade" title={({tickets:"Tickets Movidesk",links:"Vínculos Movidesk → Azure",azure:"Work Items Azure DevOps",services:"Catálogo de serviços"} as const)[integrationDetailKey]} identifier={integrationHealth ? `${Object.keys(integrationHealth.sources).length} fonte(s)` : undefined} onClose={()=>setIntegrationDrawerOpen(false)}/>
        <Stack spacing={1.25} sx={{p:2}}>
          <Typography variant="body2" color="text.secondary">{({tickets:"Tickets Movidesk no escopo operacional.",links:"Vínculos entre tickets Movidesk e Tasks do Azure DevOps.",azure:"Work Items encontrados no recorte operacional.",services:"Metadados de serviços usados para classificar os atendimentos."} as const)[integrationDetailKey]}</Typography>
          {integrationHealth&&(() => {
            const selected = {
              tickets: [{title:"Tickets Movidesk",value:integrationHealth.tickets,description:"Tickets no escopo operacional."}],
              links: [{title:"Vínculos Movidesk → Azure",value:integrationHealth.linkedTasks,description:`${integrationHealth.taskLinkCoveragePct}% dos tickets com Task vinculada.`}],
              azure: [{title:"Work Items Azure DevOps",value:integrationHealth.azureItems,description:"Work Items encontrados no recorte operacional."}],
              services: [{title:"Serviços no catálogo",value:integrationHealth.catalogServices,description:"Serviços observados no recorte."}],
            }[integrationDetailKey];
            return selected.map(item=><Card key={item.title} variant="outlined" sx={{borderRadius:2.5}}><CardContent sx={{p:1.5,"&:last-child":{pb:1.5}}}><Stack direction="row" spacing={1.25} sx={{alignItems:"center"}}><Box sx={{flex:1,minWidth:0}}><Typography sx={{fontWeight:800}}>{item.title}</Typography><Typography variant="caption" color="text.secondary">{item.description}</Typography></Box><Typography sx={{fontWeight:900,fontSize:"1.15rem"}}>{item.value}</Typography></Stack></CardContent></Card>);
          })()}
          {integrationHealth&&integrationDetailKey==="links"&&<DetailSection title="Cobertura de vínculos"><Stack direction="row" sx={{justifyContent:"space-between",mb:.4}}><Typography variant="body2">Tickets com Task vinculada</Typography><Typography variant="body2" sx={{fontWeight:800}}>{integrationHealth.taskLinkCoveragePct}%</Typography></Stack><LinearProgress variant="determinate" value={Math.max(0,Math.min(100,integrationHealth.taskLinkCoveragePct||0))} sx={{height:7,borderRadius:4}}/></DetailSection>}
          {integrationHealth&&integrationDetailKey==="services"&&<DetailSection title="Qualidade da classificação">{[["Serviço",integrationHealth.serviceCoveragePct],["Causa",integrationHealth.causeCoveragePct],["Área de negócio",integrationHealth.businessAreaCoveragePct]].map(([label,value])=><Box key={String(label)} sx={{mb:1}}><Stack direction="row" sx={{justifyContent:"space-between",mb:.4}}><Typography variant="body2">{label}</Typography><Typography variant="body2" sx={{fontWeight:800}}>{value}%</Typography></Stack><LinearProgress variant="determinate" value={Math.max(0,Math.min(100,Number(value)||0))} sx={{height:7,borderRadius:4}}/></Box>)}</DetailSection>}
          {integrationHealth&&<DetailSection title="Origem do indicador"><Typography variant="body2" color="text.secondary">{integrationHealth.sources[integrationDetailKey] ?? (integrationDetailKey==="tickets" ? "Tickets Movidesk no escopo operacional." : integrationDetailKey==="links" ? "Vínculos entre tickets Movidesk e Tasks Azure." : integrationDetailKey==="azure" ? "Work Items do Azure DevOps." : "Catálogo de serviços e classificação dos atendimentos.")}</Typography></DetailSection>}
          <Divider />
          <DetailSection title={integrationDetailKey==="tickets" ? "Atendimentos do período" : integrationDetailKey==="links" ? "Atendimentos e Tasks vinculadas" : integrationDetailKey==="azure" ? "Work Items vinculados ao período" : "Serviços ativos do catálogo"}>
            {integrationRecordsLoading ? <Box sx={{py:4,display:"grid",placeItems:"center"}}><CircularProgress size={26}/></Box>
            : integrationRecordsError ? <Alert severity="error">{integrationRecordsError}</Alert>
            : integrationRecords ? <>
              <Typography variant="caption" color="text.secondary" sx={{display:"block",mb:1}}>{integrationRecords.total} registro(s) encontrado(s) · {integrationRecords.loaded} exibido(s)</Typography>
              {integrationDetailKey!=="services" && integrationDetailKey!=="azure" && integrationRecords.tickets.map(ticket=><Button key={ticket.movideskId} fullWidth variant="outlined" onClick={()=>navigate(`/tickets?movidesk=${ticket.movideskId}`)} sx={{justifyContent:"flex-start",textAlign:"left",textTransform:"none",mb:.75,p:1.2}}><Box sx={{minWidth:0,width:"100%"}}><Typography sx={{fontWeight:800}}>#{ticket.movideskId} · {ticket.subject}</Typography><Typography variant="caption" color="text.secondary">{[ticket.status,ticket.client,ticket.owner].filter(Boolean).join(" · ")}</Typography>{integrationDetailKey==="links"&&<Typography variant="caption" sx={{display:"block",mt:.3,color:"primary.main"}}>{ticket.taskNumber ? `Task #${ticket.taskNumber} · ${ticket.workItem?.title ?? ticket.taskTitle ?? "Work Item não localizado no Azure"} · ${ticket.workItem?.state ?? ticket.taskStatus ?? "Estado não informado"}` : "Sem Task vinculada"}</Typography>}</Box></Button>)}
              {(integrationDetailKey==="azure" || integrationDetailKey==="links") && integrationRecords.workItems.map(item=><Button key={item.id} fullWidth variant="outlined" onClick={()=>item.remoteUrl ? window.open(item.remoteUrl,"_blank","noopener,noreferrer") : undefined} sx={{justifyContent:"flex-start",textAlign:"left",textTransform:"none",mb:.75,p:1.2}}><Box sx={{minWidth:0,width:"100%"}}><Typography sx={{fontWeight:800}}>#{item.id} · {item.title}</Typography><Typography variant="caption" color="text.secondary">{[item.workItemType,item.state,item.client,item.assignedToName].filter(Boolean).join(" · ")}</Typography></Box></Button>)}
              {integrationDetailKey==="services" && integrationRecords.services.map(service=><Box key={service.id} sx={{border:"1px solid",borderColor:"divider",borderRadius:2,p:1.2,mb:.75}}><Typography sx={{fontWeight:800}}>{service.name}</Typography><Typography variant="caption" color="text.secondary">{[`ID ${service.id}`,service.defaultCategory,service.defaultUrgency,`${service.ticketCount} ocorrência(s) em campos de serviço no período`].filter(Boolean).join(" · ")}</Typography></Box>)}
              {integrationRecords.total===0 && <Typography variant="body2" color="text.secondary">Nenhum registro encontrado para o período e escopo selecionados.</Typography>}
              {integrationRecords.truncated && <Alert severity="info">A lista foi limitada para preservar o desempenho.</Alert>}
            </> : <Typography variant="body2" color="text.secondary">Abra o card para carregar os registros.</Typography>}
          </DetailSection>
        </Stack>
      </Drawer>
      <Drawer anchor="right" open={Boolean(slaComponentDetail)} onClose={()=>setSlaComponentDetail(null)} slotProps={{paper:{sx:detailDrawerPaperSx}}}>
        <DetailPanelHeader eyebrow="Saúde SLA × OLA" title={slaComponentDetail?.label ?? "Componente"} onClose={()=>setSlaComponentDetail(null)}/>
        <Stack spacing={1.5} sx={{p:2}}>
          {slaComponentDetail&&<Card variant="outlined" sx={{borderRadius:2.5}}><CardContent><Typography variant="overline" color="text.secondary">Pontuação do componente selecionado</Typography><Typography sx={{fontWeight:900,fontSize:"2rem",color:"primary.main"}}>{slaComponentDetail.score}%</Typography><LinearProgress variant="determinate" value={Math.max(0,Math.min(100,slaComponentDetail.score))} sx={{height:8,borderRadius:5,mt:1}}/><Typography variant="body2" sx={{mt:1}}>{slaComponentDetail.detail}</Typography><Typography variant="body2" sx={{mt:1}}>Peso no índice: {slaComponentDetail.weight}% · contribuição ponderada: {(slaComponentDetail.score*slaComponentDetail.weight/100).toLocaleString("pt-BR",{maximumFractionDigits:2})} pontos.</Typography></CardContent></Card>}
          <Typography variant="body2" color="text.secondary">Este painel detalha somente o componente selecionado. Para consultar as regras gerais de cálculo, abra a metodologia.</Typography>
          <Button variant="outlined" onClick={()=>{setSlaComponentDetail(null);setSlaInfoDrawerOpen(true)}}>Ver metodologia completa</Button>
        </Stack>
      </Drawer>
      <Drawer anchor="right" open={slaInfoDrawerOpen} onClose={()=>setSlaInfoDrawerOpen(false)} slotProps={{paper:{sx:detailDrawerPaperSx}}}>
        <DetailPanelHeader eyebrow="Metodologia" title="SLA × OLA · Suporte x Desenvolvimento" onClose={()=>setSlaInfoDrawerOpen(false)}/>
        <Stack spacing={1.5} sx={{p:2}}>
          <Alert severity="info" variant="outlined">Análise preliminar, dependente da qualidade dos vínculos e timestamps disponíveis.</Alert>
          <DetailSection title="Etapas da linha do tempo"><DetailFieldGrid fields={[["OLA Suporte","Abertura do ticket Movidesk → abertura da Task no Azure"],["OLA Desenvolvimento","Abertura da Task → conclusão no Azure"],["SLA final","Tempo total; calculado apenas para Tasks concluídas"],["Tasks abertas","Consumo acumulado até o fim do recorte para identificar risco"]]}/></DetailSection>
          {slaDevelopment&&<DetailSection title="Qualidade dos dados"><DetailFieldGrid fields={[["Correções no período",slaDevelopment.dataQuality.bugsInPeriod],["Vinculadas",slaDevelopment.dataQuality.linked],["Sem Azure",slaDevelopment.dataQuality.missingAzure],["Sem abertura da Task",slaDevelopment.dataQuality.missingTaskCreatedAt],["Sem prioridade",slaDevelopment.dataQuality.missingPriority],["Linha temporal inválida",slaDevelopment.dataQuality.invalidTimeline??0],["Calendário",slaDevelopment.rule.schedule],["Estado de conclusão",slaDevelopment.rule.taskEndState]]}/></DetailSection>}
          <Typography variant="body2" color="text.secondary">Feriados, pausas e exceções precisam ser validados antes de tratar os resultados como SLA oficial.</Typography>
        </Stack>
      </Drawer>
      <Drawer anchor="right" open={Boolean(slaDetail)} onClose={()=>setSlaDetail(null)} slotProps={{ paper:{ sx:detailDrawerPaperSx } }}>
        <DetailPanelHeader eyebrow="SLA × OLA" title={slaDetail?.title ?? "Detalhes"} identifier={slaDetail ? `${slaDetail.rows.length} item(ns)` : undefined} onClose={()=>setSlaDetail(null)} />
        <Stack spacing={1.2} sx={{ p:2 }}>{slaDetail?.rows.map((row)=><Button key={row.movideskId} variant="outlined" onClick={()=>navigate(`/tickets?movidesk=${row.movideskId}`)} sx={{ textTransform:"none", textAlign:"left", justifyContent:"flex-start", p:1.25 }}><Box><Typography sx={{fontWeight:800}}>#{row.movideskId} · {row.subject}</Typography><Typography variant="caption" color="text.secondary">{[row.client,row.owner,row.urgency,`Task #${row.taskNumber}`].filter(Boolean).join(" · ")}</Typography><Typography variant="caption" sx={{display:"block",mt:.35}}>Suporte {formatHours(row.supportMinutes)} · Desenvolvimento {formatHours(row.factoryMinutes ?? 0)} · Total {formatHours(row.totalMinutes ?? 0)}</Typography></Box></Button>)}</Stack>
      </Drawer>
      <Drawer anchor="right" open={Boolean(csatDetailTitle)} onClose={closeCsatDetails} slotProps={{ paper:{ sx:detailDrawerPaperSx } }}>
        <DetailPanelHeader eyebrow="CSAT" title={csatDetailTitle || "Avaliações"} identifier={csatDetail ? `${csatDetail.total} resposta(s)` : undefined} onClose={closeCsatDetails} />
        {csatDetailError && <Alert severity="error" sx={{ m: 2 }}>{csatDetailError}</Alert>}
        {csatDetail && !csatDetail.items.length && <Alert severity="info" sx={{ m: 2 }}>Nenhuma avaliação no recorte.</Alert>}
        {csatDetailLoading ? <Box sx={{py:8,display:"grid",placeItems:"center"}}><CircularProgress/></Box> : <Stack spacing={1.2} sx={{p:2}}>{csatDetail?.items.map((item)=><Button key={item.id} variant="outlined" onClick={()=>item.ticketId&&navigate(`/tickets?movidesk=${item.ticketId}`)} sx={{textTransform:"none",textAlign:"left",justifyContent:"flex-start",p:1.25}}><Box><Stack direction="row" spacing={1} sx={{alignItems:"center"}}><Typography sx={{fontWeight:800}}>#{item.ticketId} · {item.subject}</Typography><Chip size="small" label={item.value ?? "—"}/></Stack><Typography variant="caption" color="text.secondary">{[item.client,item.owner,item.service].filter(Boolean).join(" · ")}</Typography>{item.commentary&&<Typography variant="body2" sx={{mt:.65}}>{item.commentary}</Typography>}</Box></Button>)}{csatDetail?.truncated&&<Alert severity="info">Recorte limitado aos 500 registros mais recentes.</Alert>}</Stack>}
      </Drawer>
      <Drawer anchor="right" open={Boolean(detailTitle)} onClose={closeDetails} slotProps={{ paper: { sx: detailDrawerPaperSx } }}>
        <DetailPanelHeader eyebrow="Coordenação" title={detailTitle || "Detalhes"} identifier={details ? `${details.total} item(ns) no recorte · ${details.loaded ?? (details.tickets.length + details.workItems.length)} carregado(s)` : undefined} onClose={closeDetails} />
        {detailLoading ? <Box sx={{ py: 8, display: "grid", placeItems: "center" }}><CircularProgress /></Box> : detailError ? <Alert severity="error" sx={{m:2}}>{detailError}</Alert> : details ? (
          <Stack spacing={2}>
            {details.truncated && <Alert severity="info">Este recorte possui {details.total} item(ns). Exibindo {details.loaded ?? (details.tickets.length + details.workItems.length)} registro(s) carregado(s).</Alert>}
            {details.tickets.length > 0 && <ExportTicketsButton tickets={details.tickets.map((ticket) => ({ ...ticket, service: [ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel].filter(Boolean).join(" » ") || ticket.service }))} title={detailTitle || "Recorte operacional"} subtitle="Central da Coordenação · recorte para análise" />}
            {details.tickets.length > 0 && <DetailSection title="Atendimentos Movidesk"><Stack spacing={1}>{details.tickets.map((ticket) => (
              <Button key={ticket.movideskId} variant="outlined" onClick={() => navigate(`/tickets?movidesk=${ticket.movideskId}`)} sx={{ justifyContent: "flex-start", textTransform: "none", textAlign: "left", p: 1.25 }}>
                <Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 800 }}>#{ticket.movideskId} · {ticket.subject}</Typography><Typography variant="caption" color="text.secondary">{[ticket.status, ticket.urgency, ticket.client, ticket.owner].filter(Boolean).join(" · ")}</Typography>
                {(ticket.serviceThirdLevel || ticket.serviceSecondLevel || ticket.serviceFirstLevel || ticket.service) && <Typography variant="caption" color="primary.main" sx={{ display: "block", mt: .35 }}>{[ticket.serviceFirstLevel, ticket.serviceSecondLevel, ticket.serviceThirdLevel].filter(Boolean).join(" » ") || ticket.service}</Typography>}
                {(ticket.category || ticket.cause) && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{[ticket.category, ticket.cause].filter(Boolean).join(" · ")}</Typography>}</Box>
              </Button>
            ))}</Stack></DetailSection>}
            {details.workItems.length > 0 && <DetailSection title="Work Items Azure"><Stack spacing={1}>{details.workItems.map((item) => (
              <Button key={item.id} variant="outlined" onClick={() => navigate(item.workItemType.toLocaleLowerCase("pt-BR").includes("apoio") ? `/apoios?task=${item.id}` : item.workItemType.toLocaleLowerCase("pt-BR").includes("evolu") ? `/evolucoes?task=${item.id}` : `/correcoes?task=${item.id}`)} sx={{ justifyContent: "flex-start", textTransform: "none", textAlign: "left", p: 1.25 }}>
                <Box sx={{ minWidth: 0 }}><Typography sx={{ fontWeight: 800 }}>#{item.id} · {item.title}</Typography><Typography variant="caption" color="text.secondary">{[item.workItemType, item.state, item.client, item.assignedToName ?? "Sem responsável"].filter(Boolean).join(" · ")}</Typography></Box>
              </Button>
            ))}</Stack></DetailSection>}
            {details.total === 0 && <Alert severity="info">Nenhum registro encontrado para este recorte.</Alert>}
            {details.analyst && <DetailSection title="Escopo do analista"><DetailFieldGrid fields={[["Analista", details.analyst], ["Total carregado", details.total]]} /></DetailSection>}
          </Stack>
        ) : null}
      </Drawer>
    </Box>
  );
}

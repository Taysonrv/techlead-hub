import { teamEffectiveness, type SupportHours } from "./indicators/model";
import { brasiliaDateKey } from "../utils/coordinationPeriod";
import { HubCardHeader } from "../components/HubCardHeader";
import { SUPPORT_ANALYSTS } from "../config/supportAnalysts";
import { DetailDrawer } from "../components/DetailDrawer";
import { TicketDrilldownExplorer } from "../components/TicketDrilldownExplorer";
import { KpiGrid } from "../components/KpiGrid";
import { FavoriteAction } from "../components/FavoriteAction";
import { SlaInvestigationPanel } from "../components/SlaInvestigationPanel";
import { KpiCard as ExecutiveKpiCard } from "../components/KpiCard";
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  Popover,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Typography,
} from "@mui/material";

import {
  InfoOutlined,
} from "@mui/icons-material";

import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";
import { api } from "../services/api";
import { getTicketSnapshot, getTicketSnapshotState, subscribeTicketSnapshotRefresh } from "../services/ticketSnapshot";
import { useFilters } from "../context/FiltersContext";
import { PortfolioPeriodFilters } from "../components/PortfolioFilter";
import { type Portfolio } from "../utils/portfolio";
import { PageHeader } from "../components/PageHeader";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { ExportTicketsButton } from "../components/ExportTicketsButton";
import { analyticalPanelSx } from "../theme/layoutTokens";
import { useTheme } from "@mui/material/styles";
import { ExecutiveSection } from "../components/ExecutiveSection";
import { ContentState } from "../components/ContentState";
import { AsyncState } from "../components/AsyncState";

import {
  aliareColors,
} from "../theme/theme";

import {
  deadlineColors,
  semanticChartColors,
} from "../theme/chartPalette";

import {
  calculateServiceLevel,
  formatServiceMinutes,
  type DeadlineLevel,
  type ServiceLevelResult,
} from "../utils/serviceLevel";
import { formatSlaCompliance } from "../utils/coordinationSlaHealth";
import { calculateTimestampSla, slaTargets } from "../utils/timestampSla";
import { buildMonthlySla } from "../utils/monthlySla";
import { SelectableLines } from "../components/ExecutiveChartControls";
import { auditOperationalMetrics, buildOperationalCohorts, isOperationallyOpen, summarizeSurveys } from "../utils/operationalMetrics";

const normalizePerson = (value?: string | null) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleUpperCase("pt-BR");
const isOfficialSupportAnalyst = (value?: string | null) => SUPPORT_ANALYSTS.some((analyst) => normalizePerson(analyst) === normalizePerson(value));

type Ticket = {
  id: number;
  movideskId: number;
  protocol: string | null;
  subject: string;
  client: string | null;
  contact: string | null;
  owner: string | null;
  team: string | null;
  category: string | null;
  cause: string | null;
  urgency: string | null;
  status: string;
  baseStatus: string | null;
  justification: string | null;
  service: string | null;
  department: string | null;
  createdDate: string;
  dueDate: string | null;
  firstResponseDueDate: string | null;
  firstResponseDate: string | null;
  surveyResponses?: { value: number; responseDate: string }[];
  resolvedDate: string | null;
  closedDate: string | null;
  lifetimeMinutes: number | null;
  stoppedMinutes: number | null;
  stoppedWorkingMinutes?: number | null;
  taskNumber: number | null;
  taskStatus: string | null;
  deliveredVersion: string | null;
  isWithSimer?: boolean;
};

type ExecutiveQuality = { sla:{summary:{bugsWithTask:number;concluded:number;supportWithinOla:number;factoryWithinOla:number;totalWithinSla:number;avgSupportMinutes:number;avgFactoryMinutes:number;avgTotalMinutes:number}} };

type DeadlineBucket =
  | "within"
  | "attention"
  | "critical"
  | "overdue"
  | "withoutDeadline"
  | "notApplicable";

type EvaluatedTicket = {
  ticket: Ticket;
  serviceLevel: ServiceLevelResult;
};

type DrilldownState = {
  title: string;
  subtitle?: string;
  tickets: Ticket[];
};

type CardInfo = {
  title: string;
  summary: string;
  calculation: string;
  source: string;
  reference?: string;
  periodRule: string;
  notes?: string;
};

type AnalystPerformance = {
  owner: string;
  total: number;
  measured: number;
  excluded: number;
  firstResponseEligible: number;
  firstResponseRate: number;
  resolutionEligible: number;
  resolutionRate: number;
  open: number;
  atRisk: number;
  score: number;

  tickets: Ticket[];
  measuredTickets: Ticket[];
  firstResponseTickets: Ticket[];
  resolutionTickets: Ticket[];
  riskTickets: Ticket[];
};

export function Performance() {
  const { portfolio } = useFilters();
  return <FilteredPerformance key={portfolio} portfolio={portfolio} />;
}

function FilteredPerformance({ portfolio }: { portfolio: Portfolio }) {
  const navigate = useNavigate();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const performancePanelSx = { ...analyticalPanelSx, mb: 1.75 } as const;
  const [hiddenTrendSeries, setHiddenTrendSeries] = useState<Set<string>>(() => new Set());
  const [analystsPage, setAnalystsPage] = useState(0);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadRequestRef = useRef<AbortController | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [supportHours, setSupportHours] = useState<SupportHours | null>(null);
  const [executiveQuality, setExecutiveQuality] = useState<ExecutiveQuality | null>(null);
  const [qualityRefreshVersion, setQualityRefreshVersion] = useState(0);
  useVisiblePolling(() => setQualityRefreshVersion((value) => value + 1), 120_000);

  const {
    effectiveStartDate,
    effectiveEndDate,
  } = useFilters();

  const [retryCount, retryTickets] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadRequestRef.current?.abort();
    loadRequestRef.current = controller;

    let refreshing = false;
    async function loadTickets(initial = false) {
      if (refreshing) return;
      refreshing = true;
      try {
        if (initial) setLoading(true);
        if (initial) setError(null);
        const snapshot = await getTicketSnapshot<Ticket>(portfolio);
        if (!controller.signal.aborted) {
          setTickets(snapshot);
          setError(getTicketSnapshotState(portfolio).lastErrorAt ? "A atualização falhou. Exibindo os últimos dados carregados; uma nova tentativa será feita automaticamente." : null);
        }
      } catch (requestError) {
        if (controller.signal.aborted) return;
        console.error("Erro ao carregar desempenho:", requestError);
        setError("Não foi possível carregar os indicadores de desempenho.");
      } finally {
        refreshing = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadTickets(true);
    const unsubscribeRefresh = subscribeTicketSnapshotRefresh(() => { void loadTickets(); });
    return () => {
      unsubscribeRefresh();
      controller.abort();
    };
  }, [portfolio, retryCount]);

  useEffect(() => {
    const controller = new AbortController();
    const params = { portfolio, startDate: brasiliaDateKey(effectiveStartDate), endDate: brasiliaDateKey(effectiveEndDate) };
    if (portfolio === "production") {
      api.get<SupportHours>("/dashboard/support-hours", { signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) setSupportHours(data); })
        .catch(() => { if (!controller.signal.aborted) setSupportHours(null); });
    }
    setExecutiveQuality(null);
    api.get("/coordination/sla-development", { params, signal:controller.signal }).then(sla => {
      if (!controller.signal.aborted) setExecutiveQuality({sla:sla.data});
    })
      .catch(()=>{ if(!controller.signal.aborted) setExecutiveQuality(null); });
    return ()=>controller.abort();
  }, [qualityRefreshVersion, portfolio, effectiveStartDate, effectiveEndDate]);

  const periodBounds = useMemo(() => ({
    start: effectiveStartDate,
    end: effectiveEndDate,
  }), [effectiveStartDate, effectiveEndDate]);

  const operationalCohorts = useMemo(
    () => buildOperationalCohorts(tickets, periodBounds, "allImported"),
    [tickets, periodBounds],
  );
  const csat = useMemo(() => summarizeSurveys(tickets, periodBounds), [tickets, periodBounds]);
  const periodTickets = operationalCohorts.entries;
  const currentBacklog = operationalCohorts.backlog;

  const effectiveness = supportHours && teamEffectiveness(supportHours, {
    from: brasiliaDateKey(periodBounds.start), to: brasiliaDateKey(periodBounds.end),
  });

  const timestampResponseSla = useMemo(
    () => calculateTimestampSla(periodTickets, "response"),
    [periodTickets],
  );

  const operationalSummary = useMemo(() => {
    const resolvedInPeriod = operationalCohorts.resolved;
    const closedInPeriod = operationalCohorts.closed;
    const completedCohort = periodTickets.filter((ticket) => ["Resolved", "Closed"].includes(ticket.baseStatus ?? "") && Boolean(ticket.resolvedDate || ticket.closedDate));
    const resolutionMinutes = resolvedInPeriod
      .map((ticket) => ticket.lifetimeMinutes)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0);
    const avgMinutes = resolutionMinutes.length
      ? Math.round(resolutionMinutes.reduce((sum,value)=>sum+value,0)/resolutionMinutes.length)
      : null;
    return {
      opened: periodTickets.length,
      closed: closedInPeriod.length,
      pending: currentBacklog.length,
      effectiveness: periodTickets.length ? Math.round(completedCohort.length / periodTickets.length * 1000) / 10 : 0,
      avgResolutionMinutes: avgMinutes,
      resolved: resolvedInPeriod.length,
      completedCohort: completedCohort.length,
    };
  }, [periodTickets, currentBacklog, operationalCohorts]);

  // SLA de solução é um indicador de saídas: o Movidesk atribui o ticket ao
  // período pela data em que a solução ocorreu, e não pela data de abertura.
  const solutionPeriodTickets = operationalCohorts.resolved;

  const timestampSolutionSla = useMemo(
    () => calculateTimestampSla(solutionPeriodTickets, "solution"),
    [solutionPeriodTickets],
  );

  const metricAudit = useMemo(() => auditOperationalMetrics({
    entries: periodTickets.length,
    resolved: operationalCohorts.resolved.length,
    closed: operationalCohorts.closed.length,
    backlog: currentBacklog.length,
    responseMeasured: timestampResponseSla.measured,
    responseWithin: timestampResponseSla.within,
    solutionMeasured: timestampSolutionSla.measured,
    solutionWithin: timestampSolutionSla.within,
  }), [periodTickets, operationalCohorts, currentBacklog, timestampResponseSla, timestampSolutionSla]);

  /* =======================================================
     MOTOR OPERACIONAL DE PRAZOS

     Usado para risco e priorização do backlog. O realizado
     realizado de SLA vem dos timestamps sincronizados acima.
  ======================================================= */

  const evaluatedTickets = useMemo<EvaluatedTicket[]>(() => {
    return periodTickets.map((ticket) => ({
      ticket,
      serviceLevel: calculateServiceLevel({
        urgency: ticket.urgency,
        category: ticket.category,
        cause: ticket.cause,
        subject: ticket.subject,
        createdDate: ticket.createdDate,
        dueDate: ticket.dueDate,
        baseStatus: ticket.baseStatus,
        firstResponseDate: ticket.firstResponseDate,
        firstResponseDueDate: ticket.firstResponseDueDate,
        resolvedDate: ticket.resolvedDate,
        closedDate: ticket.closedDate,
        stoppedMinutes: ticket.stoppedMinutes,
        stoppedWorkingMinutes: ticket.stoppedWorkingMinutes,
        // Até o perfil VIP existir no banco, usamos STANDARD.
        profile: "STANDARD",
      }),
    }));
  }, [periodTickets]);

  const measuredTickets = useMemo(() => {
    return evaluatedTickets.filter((item) =>
      item.serviceLevel.applicable &&
      isSupportedServiceCategory(item.ticket.category, item.ticket.cause)
    );
  }, [evaluatedTickets]);

  const excludedTickets = useMemo(() => {
    return evaluatedTickets.filter((item) =>
      !item.serviceLevel.applicable ||
      !isSupportedServiceCategory(item.ticket.category, item.ticket.cause)
    );
  }, [evaluatedTickets]);

  const riskGroups = useMemo(() => {
    const open = measuredTickets.filter((item) => isOpen(item.ticket));

    const groups: Record<DeadlineBucket, EvaluatedTicket[]> = {
      within: [],
      attention: [],
      critical: [],
      overdue: [],
      withoutDeadline: [],
      notApplicable: [],
    };

    open.forEach((item) => {
      groups[getDeadlineBucket(item)].push(item);
    });

    return { open, ...groups };
  }, [measuredTickets]);

  const excludedOpenTickets =
    useMemo(
      () =>
        excludedTickets.filter(
          (item) =>
            isOpen(
              item.ticket,
            ),
        ),
      [
        excludedTickets,
      ],
    );

  const allOpenTickets =
    useMemo(
      () => [
        ...riskGroups.open.map(
          (item) =>
            item.ticket,
        ),
        ...excludedOpenTickets.map(
          (item) =>
            item.ticket,
        ),
      ],
      [
        riskGroups.open,
        excludedOpenTickets,
      ],
    );

  const operationHealth = useMemo(() => {
    const riskRate = percentage(
      riskGroups.overdue.length + riskGroups.critical.length,
      riskGroups.open.length
    );

    const firstScore =
      timestampResponseSla.measured > 0
        ? timestampResponseSla.percentage ?? 0
        : 100;

    const resolutionScore =
      timestampSolutionSla.measured > 0
        ? timestampSolutionSla.percentage ?? 0
        : 100;

    const riskScore = Math.max(0, 100 - riskRate);

    const score = Math.round(
      firstScore * 0.35 + resolutionScore * 0.4 + riskScore * 0.25
    );

    return {
      score,
      label: healthLabel(score),
    };
  }, [timestampResponseSla, timestampSolutionSla, riskGroups]);

  const analysts = useMemo<AnalystPerformance[]>(() => {
    const map = new Map<string, EvaluatedTicket[]>();

    evaluatedTickets.forEach((item) => {
      if (portfolio === "implementation" && !isOfficialSupportAnalyst(item.ticket.owner)) return;
      const key = SUPPORT_ANALYSTS.find((analyst) => normalizePerson(analyst) === normalizePerson(item.ticket.owner)) ?? (item.ticket.owner?.trim() || "Sem responsável");
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    });

    const solutionsByOwner = new Map<string, Ticket[]>();
    for (const ticket of solutionPeriodTickets) {
      if (portfolio === "implementation" && !isOfficialSupportAnalyst(ticket.owner)) continue;
      const key = SUPPORT_ANALYSTS.find(name => normalizePerson(name) === normalizePerson(ticket.owner))
        ?? (ticket.owner?.trim() || "Sem responsável");
      if (!map.has(key)) map.set(key, []);
      if (!solutionsByOwner.has(key)) solutionsByOwner.set(key, []);
      solutionsByOwner.get(key)!.push(ticket);
    }
    return Array.from(map.entries())
      .map(([owner, ownerItems]) => {
        const operationallyMeasured = ownerItems.filter((item) =>
          item.serviceLevel.applicable &&
          isSupportedServiceCategory(item.ticket.category, item.ticket.cause)
        );

        const entries = ownerItems.map((item) => item.ticket);
        const resolutions = solutionsByOwner.get(owner) ?? [];
        const ownerTickets = [...new Set([...entries, ...resolutions])];
        const responseOfficial = calculateTimestampSla(entries, "response");
        const solutionOfficial = calculateTimestampSla(resolutions, "solution");
        const officialMeasuredIds = new Set([
          ...responseOfficial.measuredTickets,
          ...solutionOfficial.measuredTickets,
        ].map((ticket) => ticket.id));

        const open =
          operationallyMeasured.filter(
            (item) =>
              isOpen(
                item.ticket,
              ),
          );

        const atRisk =
          open.filter(
            (item) => {
              const bucket =
                getDeadlineBucket(
                  item,
                );

              return (
                bucket === "critical" ||
                bucket === "overdue"
              );
            },
          );

        const firstEvaluated = responseOfficial.measured;
        const resolutionEvaluated = solutionOfficial.measured;
        const firstRate = responseOfficial.percentage ?? 0;
        const resolutionRate = solutionOfficial.percentage ?? 0;

        const riskPenalty =
          percentage(
            atRisk.length,
            open.length,
          );

        const score =
          Math.round(
            (
              firstEvaluated > 0
                ? firstRate
                : 100
            ) *
              0.35 +
            (
              resolutionEvaluated > 0
                ? resolutionRate
                : 100
            ) *
              0.45 +
            Math.max(
              0,
              100 -
                riskPenalty,
            ) *
              0.2,
          );

        return {
          owner,
          total: ownerTickets.length,
          measured: officialMeasuredIds.size,
          excluded: ownerTickets.length - officialMeasuredIds.size,
          firstResponseEligible: firstEvaluated,
          firstResponseRate: firstRate,
          resolutionEligible: resolutionEvaluated,
          resolutionRate,
          open: open.length,
          atRisk: atRisk.length,
          score,

          tickets: ownerTickets,
          measuredTickets: ownerTickets.filter((ticket) => officialMeasuredIds.has(ticket.id)),
          firstResponseTickets: responseOfficial.measuredTickets,
          resolutionTickets: solutionOfficial.measuredTickets,
          riskTickets: atRisk.map((item) => item.ticket),
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [evaluatedTickets, solutionPeriodTickets, portfolio]);

  const monthlySla = useMemo(
    () => buildMonthlySla(tickets, periodBounds.end),
    [tickets, periodBounds.end],
  );

  const trends = useMemo(() => {
    const groups = new Map<string, { entries: Ticket[]; resolutions: Ticket[] }>();
    const add = (ticket: Ticket, date: string, key: "entries" | "resolutions") => {
      const day = brasiliaDateKey(new Date(date));
      if (!groups.has(day)) groups.set(day, { entries: [], resolutions: [] });
      groups.get(day)![key].push(ticket);
    };
    periodTickets.forEach(t => add(t, t.createdDate, "entries"));
    solutionPeriodTickets.forEach(t => add(t, t.resolvedDate!, "resolutions"));
    return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([date, group]) => ({
      date: formatShortDate(date),
      firstResponse: calculateTimestampSla(group.entries, "response").percentage,
      resolution: calculateTimestampSla(group.resolutions, "solution").percentage,
    }));
  }, [periodTickets, solutionPeriodTickets]);

  const firstResponsePie = [
    {
      name: "Dentro do prazo",
      value: timestampResponseSla.within,
      color: deadlineColors.within,
    },
    {
      name: "Fora do prazo",
      value: timestampResponseSla.outside,
      color: deadlineColors.overdue,
    },
    {
      name: "Sem medição",
      value: timestampResponseSla.unmeasured,
      color: deadlineColors.attention,
    },
  ].filter((item) => item.value > 0);

  const resolutionPie = [
    {
      name: "Dentro do prazo",
      value: timestampSolutionSla.within,
      color: deadlineColors.within,
    },
    {
      name: "Fora do prazo",
      value: timestampSolutionSla.outside,
      color: deadlineColors.overdue,
    },
    {
      name: "Sem medição",
      value: timestampSolutionSla.unmeasured,
      color: deadlineColors.attention,
    },
  ].filter((item) => item.value > 0);

  const riskPie = [
    {
      name: "Normal",
      value: riskGroups.within.length,
      color: deadlineColors.within,
    },
    {
      name: "Atenção",
      value: riskGroups.attention.length,
      color: deadlineColors.attention,
    },
    {
      name: "Crítico",
      value: riskGroups.critical.length,
      color: deadlineColors.critical,
    },
    {
      name: "Vencido",
      value: riskGroups.overdue.length,
      color: deadlineColors.overdue,
    },
    {
      name: "Fora da medição",
      value: excludedOpenTickets.length,
      color: semanticChartColors.neutral,
    },
  ].filter((item) => item.value > 0);

  if (loading || (error && tickets.length === 0)) {
    return (
      <Stack spacing={2}><PortfolioPeriodFilters /><AsyncState
        status={loading ? "loading" : "error"}
        data={tickets}
        error={error}
        onRetry={() => retryTickets(n => n + 1)}
        loading={<ContentState kind="loading" title="Carregando desempenho" minHeight={360} />}
      >
        {() => null}
      </AsyncState></Stack>
    );
  }

  return (
    <Box className="performance-sla-page" sx={{
      width: "100%", minWidth: 0,
      background: isDark ? "radial-gradient(ellipse at 90% 0%, rgba(11,184,173,.055), transparent 44%)" : "radial-gradient(ellipse at 90% 0%, rgba(23,129,229,.03), transparent 44%)",
      "& .recharts-cartesian-grid line": { stroke: theme.palette.divider },
      "& .recharts-cartesian-axis-tick text": { fill: theme.palette.text.secondary },
    }}>
      {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
      <PageHeader
        eyebrow="Qualidade operacional"
        title="Desempenho & SLA"
        description="Análise especializada de prazos, OLA, efetividade e risco — indicadores gerais permanecem no Dashboard Executivo."
        meta="SLA calculado pelos marcos temporais disponíveis, separado do risco operacional"
        action={<PortfolioPeriodFilters />}
      />
      <SlaInvestigationPanel portfolio={portfolio} />
      {metricAudit.length > 0 && (
        <Alert severity="warning" variant="outlined" sx={{ mb: 2 }}>
          Auditoria de consistência detectou {metricAudit.length} divergência(s): {metricAudit.map((item) => item.message).join(" · ")}
        </Alert>
      )}

      <Alert
        severity="info"
        variant="outlined"
        sx={{ mb: 1.5, borderRadius: 2.5, borderColor: isDark ? "rgba(56,189,248,.20)" : "rgba(30,96,130,.14)", bgcolor: isDark ? "rgba(10,29,48,.64)" : "rgba(255,255,255,.72)" }}
      >
        <strong>SLA do suporte:</strong> usa os prazos e timestamps sincronizados do Movidesk. A 1ª resposta segue as entradas do período; a solução segue os tickets resolvidos no período. Atendimentos
        sem medição ficam fora do cálculo. A solução exclui Adequação, Solicitação de serviço e Pesquisa de satisfação.
        Os prazos calculados em horas úteis são exibidos separadamente como risco operacional.
      </Alert>

      <KpiGrid sx={{mb:1.75}}>
        {portfolio === "production" && <PerformanceKpi title="Efetividade"
          value={formatSlaRate(effectiveness?.percentage ?? null)}
          description={effectiveness ? `${effectiveness.hours.toLocaleString("pt-BR", {maximumFractionDigits: 1})} h de ${effectiveness.available.toLocaleString("pt-BR", {maximumFractionDigits: 1})} h · meta 75%` : "Sem dados de apontamento"}
          accent={targetColor(effectiveness?.percentage ?? null, 75)}
          info={{ title: "Efetividade", summary: "Horas apontadas pela equipe, inclusive em tickets internos e de outros clientes.",
            calculation: "Horas apontadas ÷ horas disponíveis. Base de 8,8 h por pessoa e dia útil com apontamento ou capacidade mensal publicada no PSG.",
            source: "Movidesk e PSG", periodRule: "Data do apontamento até o último dia completo." }} />}
        <PerformanceKpi title="Entradas concluídas" onClick={() => setDrilldown({ title: "Entradas concluídas", tickets: periodTickets.filter((ticket) => ["Resolved", "Closed"].includes(ticket.baseStatus ?? "") && Boolean(ticket.resolvedDate || ticket.closedDate)) })} value={`${operationalSummary.effectiveness}%`} description={`${operationalSummary.completedCohort} concluído(s) da coorte`} accent={rateColor(operationalSummary.effectiveness)} info={{title:"Entradas concluídas",summary:"Percentual da coorte de entradas do período que já alcançou resolução ou fechamento.",calculation:"Tickets resolvidos/fechados ÷ tickets criados no período.",source:"Movidesk",periodRule:"Coorte de tickets criados no período; não confundir com SLA."}} />
        <PerformanceKpi title="TMR" onClick={() => setDrilldown({ title: "TMR", tickets: solutionPeriodTickets.filter((ticket) => typeof ticket.lifetimeMinutes === "number" && Number.isFinite(ticket.lifetimeMinutes) && ticket.lifetimeMinutes >= 0) })} value={operationalSummary.avgResolutionMinutes===null?"—":formatServiceMinutes(operationalSummary.avgResolutionMinutes)} description="Tempo médio de resolução" accent={aliareColors.purple} info={{title:"TMR",summary:"Tempo médio de resolução dos tickets resolvidos da coorte selecionada.",calculation:"Média de lifetimeMinutes dos tickets resolvidos/fechados com medição disponível.",source:"Movidesk",periodRule:"Tickets resolvidos no período com tempo de vida medido."}} />
        <PerformanceKpi title="Nota CSAT média" value={csat.average?.toLocaleString("pt-BR") ?? "—"}
          description={csat.measured ? `${csat.measured} avaliações · ${formatSlaRate(csat.percentage)} notas 4–5` : "Sem avaliações no período"}
          accent={aliareColors.green}
          info={{ title:"CSAT", summary:"Notas recebidas no período, inclusive em tickets de meses anteriores.",
            calculation:"Cada avaliação válida conta uma vez. Notas 4 e 5 são positivas.",
            source:"Pesquisa de satisfação Movidesk", periodRule:"Data da avaliação." }}
          onClick={() => setDrilldown({ title: "CSAT", tickets: csat.tickets, subtitle: `${csat.measured} avaliações em ${csat.tickets.length} tickets` })} />
      {executiveQuality && <>
        <PerformanceKpi title="OLA Suporte" value={executiveQuality.sla.summary.bugsWithTask ? `${Math.round(executiveQuality.sla.summary.supportWithinOla/executiveQuality.sla.summary.bugsWithTask*1000)/10}%` : "—"} description="Ticket → abertura da Task" accent={aliareColors.info} info={{ title:"OLA Suporte", summary:"Cumprimento do prazo interno da etapa de suporte antes do encaminhamento ao desenvolvimento.", calculation:"Ticket aberto → abertura da Task, conforme meta da prioridade.", source:"Movidesk + Azure DevOps", reference:"Timestamps do Ticket e da Task", periodRule:"Período selecionado." }} onClick={()=>navigate("/coordenacao")} />
        <PerformanceKpi title="OLA Desenvolvimento"
          value={formatSlaCompliance(executiveQuality.sla.summary.factoryWithinOla, executiveQuality.sla.summary.bugsWithTask)}
          description="Tasks abertas e concluídas" accent={aliareColors.green}
          info={{ title:"OLA Desenvolvimento", summary:"Cumprimento do prazo interno da etapa de desenvolvimento.", calculation:"Da abertura da Task até a conclusão. Para Tasks abertas, considera o tempo até o fim do período.", source:"Azure DevOps", reference:"Timestamps da Task", periodRule:"Período selecionado." }}
          onClick={()=>navigate("/coordenacao")} />
        <PerformanceKpi title="SLA ponta a ponta" value={executiveQuality.sla.summary.concluded ? `${Math.round(executiveQuality.sla.summary.totalWithinSla/executiveQuality.sla.summary.concluded*1000)/10}%` : "—"} description="Suporte + Desenvolvimento" accent={aliareColors.warning} info={{ title:"SLA ponta a ponta", summary:"Cumprimento do prazo total do fluxo dos tickets vinculados ao desenvolvimento.", calculation:"Tempo de Suporte + tempo de Desenvolvimento, conforme meta da prioridade.", source:"Movidesk + Azure DevOps", reference:"Ticket → Task → Concluída", periodRule:"Período selecionado." }} onClick={()=>navigate("/coordenacao")} />
      </>}
      </KpiGrid>

      <KpiGrid sx={{mb: 1.75}}>
        <PerformanceKpi
          title="SLA suporte · 1ª resposta"
          value={formatSlaRate(timestampResponseSla.percentage)}
          description={`${timestampResponseSla.within} dentro • ${timestampResponseSla.outside} fora • ${timestampResponseSla.unmeasured} sem medição`}
          accent={targetColor(timestampResponseSla.percentage, slaTargets.response)}
          info={{
            title: "Primeira resposta",
            summary:
              "Percentual calculado de primeiras respostas concluídas até o prazo informado no ticket.",
            calculation:
              "Dentro do prazo ÷ (dentro do prazo + fora do prazo) × 100.",
            source: "Movidesk · timestamps e prazos sincronizados",
            reference:
              "slaRealResponseDate ≤ slaResponseDueDate",
            periodRule:
              "Considera os tickets abertos dentro do período selecionado e elegíveis para medição.",
            notes:
              "Registros sem os marcos temporais necessários não entram no denominador.",
          }}
          onClick={() =>
            setDrilldown({
              title: "Prazo de primeira resposta",
              subtitle: "Atendimentos elegíveis para primeira resposta",
              tickets: timestampResponseSla.measuredTickets,
            })
          }
        />

        <PerformanceKpi
          title="SLA suporte · solução"
          value={formatSlaRate(timestampSolutionSla.percentage)}
          description={`${timestampSolutionSla.within} dentro • ${timestampSolutionSla.outside} fora • ${timestampSolutionSla.unmeasured} sem medição`}
          accent={targetColor(timestampSolutionSla.percentage, slaTargets.solution)}
          info={{
            title: "Resolução",
            summary:
              "Percentual calculado de soluções concluídas até o prazo informado no ticket.",
            calculation:
              "Dentro do prazo ÷ (dentro do prazo + fora do prazo) × 100.",
            source: "Movidesk · timestamps e prazos sincronizados",
            reference:
              "resolvedDate ≤ slaSolutionDueDate",
            periodRule:
              "Resoluções elegíveis no período, inclusive de tickets abertos anteriormente.",
            notes:
              "Registros sem os marcos temporais necessários não entram no denominador.",
          }}
          onClick={() =>
            setDrilldown({
              title: "Prazo de resolução",
              subtitle: "Atendimentos concluídos com prazo informado",
              tickets: timestampSolutionSla.measuredTickets,
            })
          }
        />

        <PerformanceKpi
          title="Em risco"
          value={riskGroups.critical.length + riskGroups.overdue.length}
          description={`${riskGroups.overdue.length} vencido(s) · ${riskGroups.critical.length} crítico(s)`}
          accent={
            riskGroups.overdue.length > 0
              ? deadlineColors.overdue
              : deadlineColors.critical
          }
          info={{
            title: "Em risco",
            summary:
              "Quantidade de atendimentos abertos classificados como críticos ou vencidos.",
            calculation:
              "Críticos + vencidos dentro da carteira aberta e medida.",
            source: "Movidesk + regra operacional do TechLead Hub",
            reference:
              "Prazo restante de primeira resposta e resolução",
            periodRule:
              "Considera a carteira medida no período selecionado.",
            notes:
              "É um indicador preditivo e operacional para priorização da coordenação.",
          }}
          onClick={() =>
            setDrilldown({
              title: "Atendimentos em risco",
              subtitle: "Tickets críticos ou já fora do prazo",
              tickets: [...riskGroups.overdue, ...riskGroups.critical].map((item) => item.ticket),
            })
          }
        />

        <PerformanceKpi
          title="Saúde da operação"
          value={`${operationHealth.score}/100`}
          description={operationHealth.label}
          accent={rateColor(operationHealth.score)}
          info={{
            title: "Saúde da operação",
            summary:
              "Índice composto que resume primeira resposta, resolução e risco atual da carteira.",
            calculation:
              "35% primeira resposta + 40% resolução + 25% componente de risco.",
            source: "TechLead Hub",
            reference:
              "Indicadores de primeira resposta, resolução e carteira crítica/vencida",
            periodRule:
              "Calculado sobre os atendimentos medidos no período selecionado.",
            notes:
              "É um índice gerencial de apoio à coordenação e é um índice gerencial e não representa um campo oficial de SLA retornado pela API.",
          }}
          onClick={() =>
            setDrilldown({
              title: "Carteira operacional",
              subtitle: "Todos os atendimentos medidos do período selecionado",
              tickets: measuredTickets.map((item) => item.ticket),
            })
          }
        />
      </KpiGrid>

      {(riskGroups.critical.length > 0 || riskGroups.overdue.length > 0) && (
        <Alert
          severity={riskGroups.overdue.length > 0 ? "error" : "warning"}
          sx={{ mb: 1.75, borderRadius: 2 }}
        >
          <strong>Atenção operacional:</strong> existem{" "}
          <strong>{riskGroups.overdue.length}</strong> atendimento(s) vencido(s) e{" "}
          <strong>{riskGroups.critical.length}</strong> próximo(s) do limite. Este bloco
          antecipa risco antes da perda do prazo.
        </Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", xl: "repeat(3, minmax(0,1fr))" },
          gap: 1.5,
          mb: 1.75,
        }}
      >
        <DonutCard
          title="Prazo de primeira resposta"
          subtitle="Distribuição dos atendimentos elegíveis"
          centerValue={formatSlaRate(timestampResponseSla.percentage)}
          centerLabel="cumprimento"
          data={firstResponsePie}
          info={{
            title: "Prazo de primeira resposta",
            summary:
              "Distribuição dos atendimentos elegíveis entre dentro do prazo, fora do prazo e pendentes.",
            calculation:
              "Cada fatia representa a quantidade de tickets na respectiva situação da primeira resposta.",
            source: "Movidesk + regra operacional do TechLead Hub",
            periodRule:
              "Considera os atendimentos elegíveis no período selecionado.",
            notes:
              "Clique em qualquer fatia ou item da legenda para abrir os tickets que compõem aquela cor.",
          }}
          onSliceClick={(name) => {
            if (name === "Dentro do prazo") {
              setDrilldown({
                title: "Primeira resposta dentro do prazo",
                tickets: timestampResponseSla.withinTickets,
              });
            } else if (name === "Fora do prazo") {
              setDrilldown({
                title: "Primeira resposta fora do prazo",
                tickets: timestampResponseSla.outsideTickets,
              });
            } else {
              setDrilldown({
                title: "Primeira resposta pendente",
                tickets: timestampResponseSla.unmeasuredTickets,
              });
            }
          }}
        />

        <DonutCard
          title="Prazo de resolução"
          subtitle="Atendimentos concluídos com prazo"
          centerValue={formatSlaRate(timestampSolutionSla.percentage)}
          centerLabel="cumprimento"
          data={resolutionPie}
          info={{
            title: "Prazo de resolução",
            summary:
              "Distribuição dos atendimentos concluídos entre dentro e fora do prazo.",
            calculation:
              "Cada fatia representa a quantidade de tickets concluídos naquela condição.",
            source: "Movidesk + regra operacional do TechLead Hub",
            periodRule:
              "Considera os atendimentos concluídos e medidos no período selecionado.",
            notes:
              "Clique em uma fatia ou item da legenda para abrir os tickets correspondentes.",
          }}
          onSliceClick={(name) => {
            if (name === "Dentro do prazo") {
              setDrilldown({
                title: "Resoluções dentro do prazo",
                tickets: timestampSolutionSla.withinTickets,
              });
              return;
            }

            if (name === "Fora do prazo") {
              setDrilldown({
                title: "Resoluções fora do prazo",
                tickets: timestampSolutionSla.outsideTickets,
              });
              return;
            }

            setDrilldown({
              title: "Resoluções em andamento",
              subtitle: "Atendimentos ainda abertos e dentro do prazo",
              tickets: timestampSolutionSla.unmeasuredTickets,
            });
          }}
        />

        <DonutCard
          title="Risco da carteira"
          subtitle="Situação atual dos atendimentos abertos"
          centerValue={allOpenTickets.length}
          centerLabel="abertos"
          data={riskPie}
          info={{
            title: "Risco da carteira",
            summary:
              "Distribuição de todos os atendimentos abertos por nível de risco de prazo, incluindo os que estão fora da medição.",
            calculation:
              "Classificação pela condição mais severa entre primeira resposta e resolução.",
            source: "Movidesk + regra operacional do TechLead Hub",
            periodRule:
              "Considera todos os atendimentos abertos do período selecionado; os fora da medição aparecem separadamente.",
            notes:
              "Clique nas cores para investigar exatamente os tickets classificados em cada situação.",
          }}
          onSliceClick={(name) => {
            const groups: Record<string, Ticket[]> = {
              Normal: riskGroups.within.map((item) => item.ticket),
              Atenção: riskGroups.attention.map((item) => item.ticket),
              Crítico: riskGroups.critical.map((item) => item.ticket),
              Vencido: riskGroups.overdue.map((item) => item.ticket),
              "Fora da medição": excludedOpenTickets.map((item) => item.ticket),
            };

            setDrilldown({
              title: `Risco da carteira: ${name}`,
              tickets: groups[name] ?? [],
            });
          }}
        />
      </Box>

      <Card elevation={0} sx={performancePanelSx}>
        <CardContent>
          <CardSectionHeader
            title="Evolução mensal do SLA"
            subtitle={`12 meses até ${periodBounds.end.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · carteira selecionada`}
            info={{
              title: "Evolução mensal do SLA",
              summary: "Compara a primeira resposta e a solução mês a mês, com a mesma metodologia dos indicadores de SLA desta tela.",
              calculation: "Atendimentos dentro do prazo ÷ atendimentos com medição válida × 100. Os meses sem medição permanecem sem valor.",
              source: "Movidesk · prazos e timestamps sincronizados",
              periodRule: "Últimos 12 meses civis, até a data final do filtro. Primeira resposta: mês da abertura. Solução: mês da resolução, inclusive atendimentos abertos em meses anteriores. O mês final pode ser parcial.",
              notes: "Selecione um ponto para consultar os atendimentos medidos e o total dentro e fora do prazo.",
            }}
          />
          <Box sx={{ mt: 2, minWidth: 0 }}>
            <SelectableLines
              embedded
              title=""
              description=""
              percent
              data={monthlySla.map(({ month, label, response, solution }) => ({
                month, label, response: response.percentage, solution: solution.percentage,
              }))}
              series={[
                { key: "response", name: "SLA de primeira resposta", color: aliareColors.green },
                { key: "solution", name: "SLA de solução", color: semanticChartColors.normal },
              ]}
              emptyMessage="Sem medições de SLA nos 12 meses da carteira selecionada."
              onInspect={(month, key) => {
                const row = monthlySla.find(item => item.month === month);
                if (!row || (key !== "response" && key !== "solution")) return;
                const metric = row[key];
                if (!metric.measured) return;
                setDrilldown({
                  title: `SLA de ${key === "response" ? "primeira resposta" : "solução"} · ${row.label}`,
                  subtitle: `${formatSlaRate(metric.percentage)} · ${metric.within} no prazo · ${metric.outside} fora do prazo · ${metric.measured} medidos`,
                  tickets: metric.measuredTickets,
                });
              }}
            />
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            Meses sem medição são exibidos como lacunas. O último mês considera os dados até a data final do filtro.
          </Typography>
        </CardContent>
      </Card>

      <Card
        elevation={0}
        sx={performancePanelSx}
      >
        <CardContent>
          <CardSectionHeader
            title="Evolução do cumprimento de prazo"
            subtitle="Tendência diária da primeira resposta e resolução"
            info={{
              title: "Evolução do cumprimento de prazo",
              summary:
                "Mostra a variação diária das taxas de primeira resposta e resolução.",
              calculation:
                "Percentual diário de tickets concluídos dentro do prazo entre os tickets concluídos medidos naquele dia.",
              source: "Movidesk + regra operacional do TechLead Hub",
              periodRule:
                "Agrupa a primeira resposta pela abertura e a solução pela resolução.",
              notes:
                "Use a tendência para identificar deterioração ou recuperação operacional ao longo do período.",
            }}
          />

          <Box sx={{ height: 300, mt: 2 }}>
            {trends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trends}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={theme.palette.divider}
                    opacity={0.55}
                  />

                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
                    tickLine={false}
                    axisLine={false}
                  />

                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
                    tickFormatter={(value) => `${value}%`}
                    tickLine={false}
                    axisLine={false}
                  />

                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid",
                      borderColor: theme.palette.divider,
                      background: theme.palette.background.paper,
                      boxShadow: "0 12px 32px rgba(0,0,0,.16)",
                    }}
                    formatter={(value, name) => [`${Number(value).toLocaleString("pt-BR")}%`, String(name)]}
                  />
                  <Legend
                    onClick={(entry) => {
                      const key = String(entry.dataKey ?? "");
                      if (key === "firstResponse" || key === "resolution") {
                        setHiddenTrendSeries((current) => {
                          const next = new Set(current);
                          if (next.has(key)) next.delete(key);
                          else if (2 - next.size > 1) next.add(key);
                          return next;
                        });
                      }
                    }}
                    formatter={(value, entry) => {
                      const key = String(entry.dataKey ?? "");
                      const active = !hiddenTrendSeries.has(key);
                      return <span style={{ opacity: active ? 1 : .38, textDecoration: active ? "none" : "line-through", cursor: "pointer" }}>{value}</span>;
                    }}
                  />

                  <Line
                    type="linear"
                    dataKey="firstResponse"
                    name="Primeira resposta"
                    stroke={aliareColors.green}
                    strokeWidth={3}
                    dot={false}
                    activeDot={{ r: 5 }}
                    animationDuration={500}
                    hide={hiddenTrendSeries.has("firstResponse")}
                  />

                  <Line
                    type="linear"
                    dataKey="resolution"
                    name="Resolução"
                    stroke={semanticChartColors.normal}
                    strokeWidth={3}
                    dot={false}
                    activeDot={{ r: 5 }}
                    animationDuration={500}
                    hide={hiddenTrendSeries.has("resolution")}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState text="Sem dados suficientes para evolução no período." />
            )}
          </Box>
        </CardContent>
      </Card>

      <Card
        elevation={0}
        sx={performancePanelSx}
      >
        <CardContent>
          <CardSectionHeader
            title="Radar de vencimento"
            subtitle="Visão preditiva da carteira aberta"
            info={{
              title: "Radar de vencimento",
              summary:
                "Distribui a carteira atual entre normal, atenção, crítico, vencido e fora da medição.",
              calculation:
                "Cada ticket é classificado pelo prazo mais severo entre primeira resposta e resolução.",
              source: "Movidesk + regra operacional do TechLead Hub",
              periodRule:
                "Considera a carteira aberta vinculada ao período selecionado.",
              notes:
                "Todos os blocos são clicáveis e abrem os tickets que formam o respectivo indicador.",
            }}
          />

          <KpiGrid sx={{ mt: 1.75 }}>
            <RiskBucket
              label="Normal"
              value={riskGroups.within.length}
              color={deadlineColors.within}
              onClick={() =>
                setDrilldown({
                  title: "Dentro do prazo",
                  tickets: riskGroups.within.map((item) => item.ticket),
                })
              }
            />

            <RiskBucket
              label="Atenção"
              value={riskGroups.attention.length}
              color={deadlineColors.attention}
              onClick={() =>
                setDrilldown({
                  title: "Atendimentos em atenção",
                  tickets: riskGroups.attention.map((item) => item.ticket),
                })
              }
            />

            <RiskBucket
              label="Crítico"
              value={riskGroups.critical.length}
              color={deadlineColors.critical}
              onClick={() =>
                setDrilldown({
                  title: "Atendimentos críticos",
                  tickets: riskGroups.critical.map((item) => item.ticket),
                })
              }
            />

            <RiskBucket
              label="Vencido"
              value={riskGroups.overdue.length}
              color={deadlineColors.overdue}
              onClick={() =>
                setDrilldown({
                  title: "Atendimentos vencidos",
                  tickets: riskGroups.overdue.map((item) => item.ticket),
                })
              }
            />

            <RiskBucket
              label="Fora da medição"
              value={excludedTickets.length}
              color={semanticChartColors.neutral}
              onClick={() =>
                setDrilldown({
                  title: "Atendimentos fora da medição",
                  subtitle: "Categorias excluídas ou sem regra oficial de prazo nesta versão",
                  tickets: excludedTickets.map((item) => item.ticket),
                })
              }
            />
          </KpiGrid>
        </CardContent>
      </Card>

      <Card
        elevation={0}
        sx={{ ...performancePanelSx, overflow: "hidden" }}
      >
        <CardContent
          sx={{
            py: 1.4,
            px: 2,
            "&:last-child": { pb: 1.4 },
          }}
        >
          <Stack
            direction={{ xs: "column", sm: "row" }}
            sx={{
              justifyContent: "space-between",
              alignItems: { xs: "flex-start", sm: "center" },
              gap: 1,
            }}
          >
            <CardSectionHeader
              title="Desempenho por analista"
              subtitle="Cumprimento de prazo, risco da carteira e índice operacional"
              info={{
                title: "Desempenho por analista",
                summary:
                  "Compara a carteira dos analistas por volume, medição de prazo, risco e índice de saúde.",
                calculation:
                  "Saúde = 35% primeira resposta + 45% resolução + 20% componente de risco por analista.",
                source: "Movidesk + regra operacional do TechLead Hub",
                periodRule:
                  "Considera entradas e resoluções no período pelo responsável atual.",
                notes:
                  "Os números e taxas são clicáveis para facilitar a análise da coordenação por analista.",
              }}
            />

            <Chip
              size="small"
              label={`${analysts.length} analista(s)`}
              variant="outlined"
              sx={{
                color: aliareColors.greenDark,
                borderColor: "rgba(24,199,122,0.30)",
                backgroundColor: "rgba(24,199,122,0.05)",
              }}
            />
          </Stack>
        </CardContent>

        <TableContainer>
          <Table size="small">
            <TableHead
              sx={{
                backgroundColor: "background.paper",
                "& .MuiTableCell-root": {
                  color: "text.secondary",
                  fontSize: "0.72rem",
                  fontWeight: 800,
                  letterSpacing: "0.02em",
                  borderBottomColor: "divider",
                },
              }}
            >
              <TableRow>
                <TableCell>Analista</TableCell>
                <TableCell align="right">Tickets</TableCell>
                <TableCell align="right">Medidos</TableCell>
                <TableCell align="right">1ª resposta</TableCell>
                <TableCell align="right">Resolução</TableCell>
                <TableCell align="right">Em risco</TableCell>
                <TableCell align="right">Saúde</TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {analysts.slice(analystsPage * 10, analystsPage * 10 + 10).map((analyst) => (
                <TableRow
                  key={analyst.owner}
                  hover
                  sx={{ "&:hover": { backgroundColor: "action.hover" } }}
                >
                  <TableCell>
                    <Box
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setDrilldown({
                          title: `Analista: ${analyst.owner}`,
                          subtitle: "Todos os tickets do analista no período",
                          tickets: analyst.tickets,
                        })
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          setDrilldown({
                            title: `Analista: ${analyst.owner}`,
                            subtitle: "Todos os tickets do analista no período",
                            tickets: analyst.tickets,
                          });
                        }
                      }}
                      sx={{ cursor: "pointer" }}
                    >
                      <Typography sx={{ fontWeight: 700, fontSize: "0.82rem", color: aliareColors.greenDark }}>
                        {analyst.owner}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {analyst.open} aberto(s)
                      </Typography>
                    </Box>
                  </TableCell>

                  <TableCell align="right">
                    <ClickableTableMetric
                      value={analyst.total}
                      onClick={() =>
                        setDrilldown({
                          title: `${analyst.owner} - Tickets`,
                          tickets: analyst.tickets,
                        })
                      }
                    />
                  </TableCell>

                  <TableCell align="right">
                    <Chip
                      size="small"
                      label={analyst.measured}
                      variant="outlined"
                      onClick={() =>
                        setDrilldown({
                          title: `${analyst.owner} - Tickets medidos`,
                          tickets: analyst.measuredTickets,
                        })
                      }
                      sx={{
                        minWidth: 38,
                        cursor: "pointer",
                        color: aliareColors.greenDark,
                        borderColor: "rgba(24,199,122,0.30)",
                      }}
                    />
                  </TableCell>

                  <TableCell align="right">
                    <RateChip
                      target={slaTargets.response} value={analyst.firstResponseRate}
                      empty={analyst.firstResponseEligible === 0}
                      onClick={() =>
                        setDrilldown({
                          title: `${analyst.owner} - Primeira resposta`,
                          tickets: analyst.firstResponseTickets,
                        })
                      }
                    />
                  </TableCell>

                  <TableCell align="right">
                    <RateChip
                      target={slaTargets.solution} value={analyst.resolutionRate}
                      empty={analyst.resolutionEligible === 0}
                      onClick={() =>
                        setDrilldown({
                          title: `${analyst.owner} - Resolução`,
                          tickets: analyst.resolutionTickets,
                        })
                      }
                    />
                  </TableCell>

                  <TableCell align="right">
                    <Chip
                      size="small"
                      label={analyst.atRisk}
                      variant="outlined"
                      onClick={() =>
                        setDrilldown({
                          title: `${analyst.owner} - Em risco`,
                          tickets: analyst.riskTickets,
                        })
                      }
                      sx={{
                        minWidth: 38,
                        cursor: "pointer",
                        color:
                          analyst.atRisk > 0
                            ? semanticChartColors.overdue
                            : aliareColors.greenDark,
                        borderColor:
                          analyst.atRisk > 0
                            ? "rgba(229,57,53,0.35)"
                            : "rgba(24,199,122,0.30)",
                      }}
                    />
                  </TableCell>

                  <TableCell align="right">
                    <RateChip
                      value={analyst.score}
                      onClick={() =>
                        setDrilldown({
                          title: `${analyst.owner} - Carteira operacional`,
                          subtitle: `Saúde ${analyst.score}/100`,
                          tickets: analyst.measuredTickets,
                        })
                      }
                    />
                  </TableCell>
                </TableRow>
              ))}

              {analysts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center">
                    <Box sx={{ py: 4 }}>
                      <Typography sx={{ fontWeight: 700 }}>
                        Sem dados de analistas no período
                      </Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
              <TablePagination
                component="div"
                count={analysts.length}
                page={Math.min(analystsPage, Math.max(0, Math.ceil(analysts.length / 10) - 1))}
                onPageChange={(_event, value) => setAnalystsPage(value)}
                rowsPerPage={10}
                rowsPerPageOptions={[10]}
                labelRowsPerPage="Itens por página"
                labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
                showFirstButton
                showLastButton
              />
      </Card>

      <DetailDrawer
        open={Boolean(drilldown)}
        onClose={() => setDrilldown(null)}
        title={drilldown?.title ?? "Atendimentos"}
        subtitle={drilldown?.subtitle ?? "Atendimentos que compõem este indicador"}
      >
        {drilldown && <TicketDrilldownExplorer initialVisible={30} actions={filtered => <ExportTicketsButton tickets={filtered} title={drilldown.title} subtitle={drilldown.subtitle ?? "Análise de desempenho"} />}
          portfolio={portfolio} key={drilldown.title} tickets={drilldown.tickets}
        extra={(ticket) => <Stack direction="row" spacing={1} sx={{alignItems:"center",justifyContent:"space-between",mt:1}}>
          <Typography variant="caption" color="text.secondary">Solução: {formatRemainingTime(ticket)}</Typography>
          <DeadlineMiniChip bucket={getDeadlineBucketFromTicket(ticket)}/>
        </Stack>}
      />}
      </DetailDrawer>
    </Box>
  );
}

function PerformanceKpi({
  title,
  value,
  description,
  accent,
  info,
  onClick,
}: {
  title: string;
  value: string | number;
  description: string;
  accent: string;
  info: CardInfo;
  onClick?: () => void;
}) {
  return <ExecutiveKpiCard title={title} value={value} subtitle={description} accent={accent} infoContent={<CardInfoButton info={info} />} onClick={onClick} />;
}

function DonutCard({
  title,
  subtitle,
  centerValue,
  centerLabel,
  data,
  info,
  onSliceClick,
}: {
  title: string;
  subtitle: string;
  centerValue: string | number;
  centerLabel: string;
  data: Array<{
    name: string;
    value: number;
    color: string;
  }>;
  info: CardInfo;
  onSliceClick?: (name: string) => void;
}) {
  const theme = useTheme();
  const [hiddenItems, setHiddenItems] = useState<Set<string>>(() => new Set());
  const visibleData = data.filter((item) => !hiddenItems.has(item.name));
  const visibleTotal = visibleData.reduce((sum, item) => sum + item.value, 0);
  const chartData = visibleData.length > 0 ? visibleData : data;
  const toggleItem = (name: string) => setHiddenItems((current) => {
    const next = new Set(current);
    if (next.has(name)) next.delete(name);
    else if (data.length - next.size > 1) next.add(name);
    return next;
  });
  return (
    <ExecutiveSection compact>
        <Stack
          direction="row"
          sx={{
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: "1rem" }}>
              {title}
            </Typography>

            <Typography variant="caption" color="text.secondary">
              {subtitle}
            </Typography>
          </Box>

          <CardInfoButton info={info} />
        </Stack>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(210px,.82fr) minmax(0,1.18fr)" }, gap: { xs: .75, md: 1.25 }, alignItems: "center", mt: 1 }}>
          <Box sx={{ height: { xs: 210, sm: 225 }, minWidth: 0 }}>
            
                      {data.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={chartData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={62}
                              outerRadius={88}
                              paddingAngle={2}
                              cornerRadius={5}
                              stroke={theme.palette.background.paper}
                              strokeWidth={1.5}
                              cursor={onSliceClick ? "pointer" : "default"}
                              onClick={(entry) => {
                                const candidate = entry as {
                                  name?: unknown;
                                  payload?: { name?: unknown };
                                };
            
                                const name =
                                  typeof candidate.name === "string"
                                    ? candidate.name
                                    : typeof candidate.payload?.name === "string"
                                    ? candidate.payload.name
                                    : null;
            
                                if (name) {
                                  onSliceClick?.(name);
                                }
                              }}
                            >
                              {chartData.map((item, index) => (
                                <Cell key={`${item.name}-${index}`} fill={item.color} />
                              ))}
                            </Pie>
            
                            <Tooltip
                              contentStyle={{
                                borderRadius: 12,
                                border: `1px solid ${theme.palette.divider}`,
                                background: theme.palette.background.paper,
                                boxShadow: "0 14px 36px rgba(0,0,0,.18)",
                              }}
                              cursor={false}
                            />
            
                            <text
                              x="50%"
                              y="47%"
                              textAnchor="middle"
                              dominantBaseline="middle"
                              style={{
                                fontSize: 23,
                                fontWeight: 800,
                                fill: theme.palette.text.primary,
                              }}
                            >
                              {hiddenItems.size > 0 ? visibleTotal : centerValue}
                            </text>
            
                            <text
                              x="50%"
                              y="59%"
                              textAnchor="middle"
                              dominantBaseline="middle"
                              style={{
                                fontSize: 11,
                                fill: theme.palette.text.secondary,
                              }}
                            >
                              {centerLabel}
                            </text>
                          </PieChart>
                        </ResponsiveContainer>
                      ) : (
                        <EmptyState text="Sem dados para este indicador." />
                      )}
          </Box>
          <Box sx={{ minWidth: 0, maxHeight: { md: 210 }, overflowY: "auto", pr: { sm: .5 } }}>
                    {data.length > 0 && (
                      <Stack spacing={0.55}>
                        {data.map((item, index) => {
                          const active = !hiddenItems.has(item.name);
                          return (
                            <Box
                              key={`${item.name}-${index}`}
                              role="button"
                              tabIndex={0}
                              onClick={() => toggleItem(item.name)}
                              onDoubleClick={() => onSliceClick?.(item.name)}
                              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") toggleItem(item.name); }}
                              sx={{
                                display: "grid", gridTemplateColumns: "10px 1fr auto", gap: .8, alignItems: "center",
                                px: .7, py: .35, borderRadius: 1, cursor: "pointer", opacity: active ? 1 : .38,
                                textDecoration: active ? "none" : "line-through", transition: "all .2s ease",
                                "&:hover": { bgcolor: "action.hover", transform: "translateX(2px)" },
                              }}
                            >
                              <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: active ? item.color : "text.disabled", boxShadow: active ? `0 0 8px ${item.color}88` : "none" }} />
                              <Typography variant="caption" sx={{ fontWeight: 700 }}>{item.name}</Typography>
                              <Typography variant="caption" sx={{ fontWeight: 900 }}>{item.value}</Typography>
                            </Box>
                          );
                        })}
                      </Stack>
                    )}
          </Box>
        </Box>
      </ExecutiveSection>
  );
}

function RiskBucket({
  label,
  value,
  color,
  onClick,
}: {
  label: string;
  value: number;
  color: string;
  onClick: () => void;
}) {
  return <ExecutiveKpiCard title={label} value={value} subtitle="Clique para ver os atendimentos" accent={color} onClick={onClick} />;
}

function RateChip({
  target,
  value,
  empty = false,
  onClick,
}: {
  value: number;
  empty?: boolean;
  target?: number;
  onClick?: () => void;
}) {
  if (empty) {
    return (
      <Chip
        size="small"
        label="—"
        variant="outlined"
        onClick={onClick}
        sx={{ cursor: onClick ? "pointer" : "default" }}
      />
    );
  }

  const color = target ? targetColor(value, target) : rateColor(value);

  return (
    <Chip
      size="small"
      label={`${value}%`}
      variant="outlined"
      onClick={onClick}
      sx={{
        minWidth: 56,
        cursor: onClick ? "pointer" : "default",
        color,
        borderColor: color,
        fontWeight: 700,
      }}
    />
  );
}

function DeadlineMiniChip({
  bucket,
}: {
  bucket: DeadlineBucket;
}) {
  const config = deadlineBucketConfig(bucket);

  return (
    <Chip
      size="small"
      label={config.label}
      variant="outlined"
      sx={{
        flexShrink: 0,
        color: config.color,
        borderColor: config.color,
        fontWeight: 700,
      }}
    />
  );
}

function getDeadlineBucket(item: EvaluatedTicket): DeadlineBucket {
  if (!item.serviceLevel.applicable) {
    return "notApplicable";
  }

  const firstLevel: DeadlineLevel = item.serviceLevel.firstResponse.completed
    ? "NORMAL"
    : item.serviceLevel.firstResponse.level;

  return strongestDeadlineBucket(firstLevel, item.serviceLevel.resolution.level);
}

function getDeadlineBucketFromTicket(ticket: Ticket): DeadlineBucket {
  const serviceLevel = calculateServiceLevel({
    urgency: ticket.urgency,
    category: ticket.category,
    cause: ticket.cause,
    subject: ticket.subject,
    createdDate: ticket.createdDate,
    dueDate: ticket.dueDate,
    baseStatus: ticket.baseStatus,
    firstResponseDate: ticket.firstResponseDate,
    firstResponseDueDate: ticket.firstResponseDueDate,
    resolvedDate: ticket.resolvedDate,
    closedDate: ticket.closedDate,
    stoppedMinutes: ticket.stoppedMinutes,
    stoppedWorkingMinutes: ticket.stoppedWorkingMinutes,
    profile: "STANDARD",
  });

  if (!serviceLevel.applicable || !isSupportedServiceCategory(ticket.category, ticket.cause)) {
    return "notApplicable";
  }

  const firstLevel: DeadlineLevel = serviceLevel.firstResponse.completed
    ? "NORMAL"
    : serviceLevel.firstResponse.level;

  return strongestDeadlineBucket(firstLevel, serviceLevel.resolution.level);
}

function strongestDeadlineBucket(
  first: DeadlineLevel,
  resolution: DeadlineLevel
): DeadlineBucket {
  const levels = [first, resolution];

  if (levels.includes("OVERDUE")) return "overdue";
  if (levels.includes("CRITICAL")) return "critical";
  if (levels.includes("ATTENTION")) return "attention";
  if (levels.every((level) => level === "NOT_APPLICABLE")) return "notApplicable";
  return "within";
}

function deadlineBucketConfig(bucket: DeadlineBucket) {
  if (bucket === "overdue") return { label: "Vencido", color: deadlineColors.overdue };
  if (bucket === "critical") return { label: "Crítico", color: deadlineColors.critical };
  if (bucket === "attention") return { label: "Atenção", color: deadlineColors.attention };
  if (bucket === "withoutDeadline") return { label: "Sem prazo", color: semanticChartColors.neutral };
  if (bucket === "notApplicable") return { label: "Fora da medição", color: semanticChartColors.neutral };
  return { label: "Normal", color: deadlineColors.within };
}

function isSupportedServiceCategory(category: string | null, cause: string | null) {
  const normalized = normalizeText([category, cause].filter(Boolean).join(" "));
  return (
    normalized.includes("duvida") ||
    normalized.includes("problema") ||
    normalized.includes("contorno") ||
    normalized.includes("bug")
  );
}

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function formatRemainingTime(ticket: Ticket) {
  const result = calculateServiceLevel({
    urgency: ticket.urgency,
    category: ticket.category,
    cause: ticket.cause,
    subject: ticket.subject,
    createdDate: ticket.createdDate,
    dueDate: ticket.dueDate,
    baseStatus: ticket.baseStatus,
    firstResponseDate: ticket.firstResponseDate,
    firstResponseDueDate: ticket.firstResponseDueDate,
    resolvedDate: ticket.resolvedDate,
    closedDate: ticket.closedDate,
    stoppedMinutes: ticket.stoppedMinutes,
    stoppedWorkingMinutes: ticket.stoppedWorkingMinutes,
    profile: "STANDARD",
  });

  if (!result.applicable || !isSupportedServiceCategory(ticket.category, ticket.cause)) {
    return "fora da medição";
  }

  if (result.resolution.completed) {
    return result.resolution.withinDeadline
      ? "concluído no prazo"
      : "concluído fora do prazo";
  }

  return formatServiceMinutes(result.resolution.remainingMinutes);
}

function targetColor(value: number | null, target: number) {
  return value === null ? aliareColors.info : value >= target ? deadlineColors.within : deadlineColors.overdue;
}

function rateColor(rate: number) {
  if (rate >= 95) {
    return deadlineColors.within;
  }

  if (rate >= 85) {
    return deadlineColors.attention;
  }

  if (rate >= 70) {
    return deadlineColors.critical;
  }

  return deadlineColors.overdue;
}

function formatSlaRate(rate: number | null) {
  return rate === null
    ? "Sem medição"
    : `${rate.toLocaleString("pt-BR", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}%`;
}

function healthLabel(score: number) {
  if (score >= 95) {
    return "Excelente";
  }

  if (score >= 85) {
    return "Muito boa";
  }

  if (score >= 70) {
    return "Atenção";
  }

  return "Crítica";
}

function percentage(numerator: number, denominator: number) {
  if (denominator <= 0) {
    return 0;
  }

  return Math.round((numerator / denominator) * 1000) / 10;
}

function isOpen(ticket: Ticket) {
  return isOperationallyOpen(ticket);
}

function formatShortDate(value: string) {
  const [, month, day] = value.split("-");
  return `${day}/${month}`;
}

function CardInfoButton({
  info,
}: {
  info: CardInfo;
}) {
  const [anchorEl, setAnchorEl] =
    useState<HTMLElement | null>(null);

  const open =
    Boolean(anchorEl);

  return (
    <>
      <IconButton
        size="small"
        aria-label={`Informações sobre ${info.title}`}
        title={`Informações sobre ${info.title}`}
        onClick={(event) => {
          event.stopPropagation();
          setAnchorEl(event.currentTarget);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
        }}
        sx={{
          width: 28,
          height: 28,
          color: "text.secondary",
          flexShrink: 0,
        }}
      >
        <InfoOutlined sx={{ fontSize: 17 }} />
      </IconButton>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{
          vertical: "bottom",
          horizontal: "right",
        }}
        transformOrigin={{
          vertical: "top",
          horizontal: "right",
        }}
        onClick={(event) => event.stopPropagation()}
        slotProps={{
          paper: {
            sx: {
              width: 340,
              maxWidth: "calc(100vw - 32px)",
              p: 2,
              borderRadius: 2,
            },
          },
        }}
      >
        <Typography sx={{ fontWeight: 800 }}>
          {info.title}
        </Typography>

        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 0.75 }}
        >
          {info.summary}
        </Typography>

        <Divider sx={{ my: 1.5 }} />

        <InfoLine
          label="Cálculo"
          value={info.calculation}
        />

        <InfoLine
          label="Fonte"
          value={info.source}
        />

        {info.reference && (
          <InfoLine
            label="Referência"
            value={info.reference}
          />
        )}

        <InfoLine
          label="Período"
          value={info.periodRule}
        />

        {info.notes && (
          <InfoLine
            label="Observação"
            value={info.notes}
          />
        )}
      </Popover>
    </>
  );
}

function InfoLine({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <Box sx={{ mt: 1 }}>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ fontWeight: 700 }}
      >
        {label}
      </Typography>

      <Typography
        variant="body2"
        sx={{ mt: 0.15, lineHeight: 1.45 }}
      >
        {value}
      </Typography>
    </Box>
  );
}

function CardSectionHeader({
  title,
  subtitle,
  info,
}: {
  title: string;
  subtitle: string;
  info: CardInfo;
}) {
  const id = "section-" + encodeURIComponent(title);
  return <Box id={id} sx={{ minWidth: 0, maxWidth: "100%" }}>
    <HubCardHeader title={title} subtitle={subtitle} tools={<>
      <CardInfoButton info={info} /><FavoriteAction title={title} targetId={id} />
    </>} />
  </Box>;
}

function ClickableTableMetric({
  value,
  onClick,
}: {
  value: number;
  onClick: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      sx={{
        p: 0,
        m: 0,
        border: 0,
        background: "transparent",
        color: "inherit",
        font: "inherit",
        fontWeight: 700,
        cursor: "pointer",
        "&:hover": {
          color: aliareColors.greenDark,
          textDecoration: "underline",
        },
      }}
    >
      {value}
    </Box>
  );
}

function EmptyState({ text }: { text: string }) {
  return <ContentState kind="empty" description={text} minHeight={120} />;
}

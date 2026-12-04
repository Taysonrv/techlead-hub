import { ClientDeliveryInsights } from "../components/ClientDeliveryInsights";
import { ClientMeetingInsights } from "../components/ClientMeetingInsights";
import { SelectableDonut, SelectableHorizontalBars, SelectableLines } from "../components/ExecutiveChartControls";
import { clientAnalyticsByRange, clientMovementTimeline } from "../utils/clientMeetingAnalytics";
import { clientDateBounds } from "../utils/clientPeriods";
import { formatCoordinationRange } from "../utils/coordinationPeriod";
import { useClientPeriods } from "../hooks/useClientPeriods";
import { KpiGrid } from "../components/KpiGrid";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Drawer,
  Autocomplete,
  Collapse,
  TextField,
  InputAdornment,
  IconButton,
  MenuItem,
  Snackbar,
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
  SearchOutlined,
  CloseOutlined,
  OpenInNewOutlined,
  ContentCopyOutlined,
  PictureAsPdfOutlined,
  ExpandMoreOutlined,
} from "@mui/icons-material";

import { useNavigate } from "react-router-dom";

import { getTicketSnapshot, getTicketSnapshotState, subscribeTicketSnapshotRefresh } from "../services/ticketSnapshot";
import { calculateTimestampSla } from "../utils/timestampSla";
import { isOperationallyOpen } from "../utils/operationalMetrics";
import { PageHeader } from "../components/PageHeader";
import { ContentState } from "../components/ContentState";
import { AsyncState } from "../components/AsyncState";
import { StatusPill } from "../components/StatusPill";
import { ExportTicketsButton } from "../components/ExportTicketsButton";
import { detailDrawerPaperSx } from "../theme/layoutTokens";
import { KpiCard as ExecutiveKpiCard } from "../components/KpiCard";
import { ExecutiveSection } from "../components/ExecutiveSection";
import { aliareColors } from "../theme/theme";
import {
  chartPalette,
  semanticChartColors,
} from "../theme/chartPalette";

/* =========================================================
   TIPOS
========================================================= */

type AzureTaskSummary = {
  id: number; workItemType: string; title: string; state: string;
  assignedToName: string | null; criticality: string | null;
  deliveredVersion: string | null; prioritized: boolean | null; blockedProcess: boolean | null;
  azureClosedAt?: string | null; stateChangedAt?: string | null; azureChangedAt: string | null;
};

type Ticket = {
  id: number;
  movideskId: number;
  ticketType?: number | null;

  protocol: string | null;
  subject: string;

  client: string | null;
  contact: string | null;

  owner: string | null;
  ownerTeam?: string | null;
  team?: string | null;

  category: string | null;
  cause: string | null;
  causeDetail?: string | null;
  urgency: string | null;
  origin?: number | null;
  createdBy?: string | null;

  status: string;
  baseStatus: string | null;

  justification: string | null;

  service: string | null;
  department: string | null;
  serviceFirstLevel?: string | null;
  serviceSecondLevel?: string | null;
  serviceThirdLevel?: string | null;
  businessArea?: string | null;

  createdDate: string;
  dueDate: string | null;

  firstResponseDueDate: string | null;
  firstResponseDate: string | null;

  resolvedDate: string | null;
  closedDate: string | null;

  lifetimeMinutes: number | null;
  stoppedMinutes: number | null;
  resolvedInFirstCall?: boolean | null;
  ownerHandoffs?: number;
  reopenCount?: number;
  reopenedDate?: string | null;
  satisfactionScore?: number | null;
  satisfactionDate?: string | null;

  taskNumber: number | null;
  taskStatus: string | null;
  deliveredVersion: string | null;
  azureWorkItem?: AzureTaskSummary | null;

  importSource?: string | null;
  importedAt?: string | null;
  importBatch?: string | null;
  isWithSimer?: boolean;
};

type AttentionLevel =
  | "normal"
  | "atencao"
  | "alto";

type ClientMetric = {
  client: string;

  total: number;
  open: number;
  critical: number;
  stopped: number;
  resolved: number;

  analysts: number;
  categories: number;

  topCategory: string;

  averageResolutionMinutes: number | null;
  measuredResolutionTimes: number;

  attentionLevel: AttentionLevel;
};

type PieDataItem = {
  name: string;
  value: number;
};

type DrilldownState = {
  title: string;
  subtitle?: string;
  tickets: Ticket[];
} | null;

/* =========================================================
   CORES DOS GRÁFICOS
========================================================= */

const PIE_COLORS = [
  ...chartPalette,
];

/* =========================================================
   COMPONENTE PRINCIPAL
========================================================= */

export function Clients() {
  const [clientsPage, setClientsPage] = useState(0);
  const navigate = useNavigate();
  const [exportingPresentation, setExportingPresentation] = useState(false);

  const [tickets, setTickets] =
    useState<Ticket[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);
  const loadRequestRef = useRef<AbortController | null>(null);

  /* Filtros locais */

  const [
    selectedClient,
    setSelectedClient,
  ] = useState("");

  const [
    category,
    setCategory,
  ] = useState("");

  const [status, setStatus] = useState("");
  const [owner, setOwner] = useState("");
  const [executiveArea, setExecutiveArea] = useState("");
  const [businessArea, setBusinessArea] = useState("");
  const [advancedFiltersOpen,setAdvancedFiltersOpen]=useState(false);

  /* Drill-down */

  const [
    drilldown,
    setDrilldown,
  ] = useState<DrilldownState>(null);

  const [drilldownQuery, setDrilldownQuery] = useState("");
  const [drilldownStatus, setDrilldownStatus] = useState<"all"|"open"|"resolved">("all");

  const [
    selectedTicket,
    setSelectedTicket,
  ] = useState<Ticket | null>(null);

  const [
    copyMessage,
    setCopyMessage,
  ] = useState("");

  const periods = useClientPeriods();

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
        setError(null);
        const snapshot = await getTicketSnapshot<Ticket>();
        if (!controller.signal.aborted) {
          setTickets(snapshot);
          setError(getTicketSnapshotState().lastErrorAt ? "A atualização falhou. Exibindo os últimos dados disponíveis." : null);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Erro ao carregar indicadores dos clientes:", err);
        setError("Não foi possível carregar os indicadores dos clientes.");
      } finally {
        refreshing = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadTickets(true);
    const unsubscribe = subscribeTicketSnapshotRefresh(() => { void loadTickets(); });
    return () => { unsubscribe(); controller.abort(); };
  }, []);

  async function exportClientPresentation() {
    if (exportingPresentation) return;
    setExportingPresentation(true);
    setError(null);

    const cleanup = () => {
      document.body.classList.remove("client-pdf-export");
      setExportingPresentation(false);
      window.removeEventListener("afterprint", cleanup);
    };

    document.body.classList.add("client-pdf-export");
    window.addEventListener("afterprint", cleanup);
    // Os gráficos responsivos precisam recalcular as dimensões depois que
    // a grade muda do dashboard para a página A4.
    window.setTimeout(() => window.dispatchEvent(new Event("resize")), 120);
    window.setTimeout(() => {
      try {
        window.print();
      } catch {
        cleanup();
        setError("Não foi possível abrir a impressão desta tela.");
      }
    }, 650);
  }


  /* =======================================================
     CLIENTES DISPONÍVEIS
  ======================================================= */

  const clientOptions = useMemo(() => {
    return Array.from(
      new Set(
        tickets.filter((ticket) => ticket.isWithSimer === true)
          .map(
            (ticket) =>
              ticket.client
          )
          .filter(
            (
              value
            ): value is string =>
              Boolean(
                value?.trim()
              )
          )
      )
    ).sort((a, b) =>
      a.localeCompare(
        b,
        "pt-BR"
      )
    );
  }, [tickets]);

  /* =======================================================
     FILTRO CLIENTE
  ======================================================= */

  const clientScopedTickets = useMemo(() => tickets.filter(ticket =>
    ticket.isWithSimer === true && (!selectedClient || ticket.client === selectedClient)
  ), [tickets, selectedClient]);

  /* =======================================================
     CATEGORIAS DO CLIENTE / PERÍODO
  ======================================================= */

  const categories = useMemo(() => {
    return Array.from(
      new Set(
        clientScopedTickets
          .map(
            (ticket) =>
              ticket.category
          )
          .filter(
            (
              value
            ): value is string =>
              Boolean(
                value?.trim()
              )
          )
      )
    ).sort((a, b) =>
      a.localeCompare(
        b,
        "pt-BR"
      )
    );
  }, [clientScopedTickets]);

  const owners = useMemo(() => Array.from(new Set(
    clientScopedTickets.map((ticket) => ticket.owner?.trim()).filter((value): value is string => Boolean(value))
  )).sort((a, b) => a.localeCompare(b, "pt-BR")), [clientScopedTickets]);

  const statuses = useMemo(() => Array.from(new Set(
    clientScopedTickets.map((ticket) => ticket.status?.trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, "pt-BR")), [clientScopedTickets]);

  const executiveAreas = useMemo(() => Array.from(new Set(
    clientScopedTickets.map(classifyExecutiveArea)
  )).sort((a, b) => a.localeCompare(b, "pt-BR")), [clientScopedTickets]);

  const businessAreas = useMemo(() => Array.from(new Set(
    clientScopedTickets.map((ticket) => ticket.businessArea?.trim()).filter((value): value is string => Boolean(value))
  )).sort((a, b) => a.localeCompare(b, "pt-BR")), [clientScopedTickets]);

  /*
   * Caso mude de cliente e a categoria atual
   * não exista para ele, limpamos automaticamente.
   */

  useEffect(() => {
    if (
      category &&
      !categories.includes(
        category
      )
    ) {
      setCategory("");
    }
  }, [
    category,
    categories,
  ]);

  useEffect(() => {
    if (owner && !owners.includes(owner)) setOwner("");
    if (status && !statuses.includes(status)) setStatus("");
  }, [owner, owners, status, statuses]);

  useEffect(() => {
    if (businessArea && !businessAreas.includes(businessArea)) setBusinessArea("");
    if (executiveArea && !executiveAreas.some((area) => area === executiveArea)) setExecutiveArea("");
  }, [businessArea, businessAreas, executiveArea, executiveAreas]);

  /* =======================================================
     ESCOPO FINAL
  ======================================================= */

  const clientOperationalTickets = useMemo(() => clientScopedTickets.filter(ticket =>
    (!category || ticket.category === category) &&
    (!status || ticket.status === status) &&
    (!owner || ticket.owner === owner) &&
    (!businessArea || ticket.businessArea === businessArea) &&
    (!executiveArea || classifyExecutiveArea(ticket) === executiveArea)
  ), [clientScopedTickets, category, status, owner, businessArea, executiveArea]);
  const byRange = useMemo(() => clientAnalyticsByRange(clientOperationalTickets), [clientOperationalTickets]);
  const analysisFor = (key: string) => byRange(periods.rangeFor(key));
  const openedFor = (key: string) => analysisFor(key).opened.currentTickets;
  const generalAnalysis = byRange(periods.general);
  const scopedTickets = generalAnalysis.opened.currentTickets;
  const generalBounds = clientDateBounds(periods.general);
  const tableTickets = openedFor("client-table");
  const tableRange = periods.rangeFor("client-table");
  useEffect(() => setClientsPage(0), [tableRange.startDate, tableRange.endDate, selectedClient, category, owner, status, businessArea, executiveArea]);

  const categoryAnalysis = analysisFor("category-trend");
  const categoryName = (ticket: Ticket) => ticket.category?.trim() || "Sem categoria";
  const categoryRanking = groupChartData(categoryAnalysis.opened.currentTickets, categoryName, Infinity);
  const topCategories = categoryRanking.slice(0, 5).map(item => item.name);
  const categorySeries = [
    ...topCategories.map((name, index) => ({ key: "category-" + name, name, color: PIE_COLORS[index]! })),
    ...(categoryRanking.length > topCategories.length ? [{ key: "other", name: "Demais categorias", color: PIE_COLORS[5]! }] : []),
  ];
  const categoryTimeline = clientMovementTimeline(categoryAnalysis).map(bucket => ({
    month: bucket.key, label: bucket.label,
    groups: new Map(categorySeries.map(series => [series.key, bucket.opened.filter(ticket =>
      series.key === "other" ? !topCategories.includes(categoryName(ticket)) : categoryName(ticket) === series.name
    )])),
  }));

  const performanceSeries = [
    { key: "response", name: "SLA 1ª resposta", color: PIE_COLORS[0]! },
    { key: "solution", name: "SLA solução", color: PIE_COLORS[1]! },
    { key: "resolution", name: "Taxa de resolução das aberturas", color: PIE_COLORS[2]! },
  ];
  const performanceTimeline = clientMovementTimeline(analysisFor("performance-trend")).map(bucket => ({
    month: bucket.key, label: bucket.label,
    response: calculateTimestampSla(bucket.opened, "response"),
    solution: calculateTimestampSla(bucket.resolved, "solution"),
    resolution: bucket.opened,
  }));

  const clients = useMemo(() => {
    const grouped =
      new Map<
        string,
        Ticket[]
      >();

    tableTickets.forEach(
      (ticket) => {
        const client =
          ticket.client ??
          "Sem cliente";

        if (
          !grouped.has(client)
        ) {
          grouped.set(
            client,
            []
          );
        }

        grouped
          .get(client)!
          .push(ticket);
      }
    );

    const result:
      ClientMetric[] =
      Array.from(
        grouped.entries()
      ).map(
        ([
          client,
          clientTickets,
        ]) => {
          const openTickets =
            clientTickets.filter(
              isOpen
            );

          const criticalTickets =
            openTickets.filter(
              (ticket) =>
                normalize(
                  ticket.urgency
                ) ===
                "critica"
            );

          const stoppedTickets =
            clientTickets.filter(
              (ticket) =>
                ticket.baseStatus ===
                "Stopped"
            );

          const resolvedTickets =
            clientTickets.filter(
              (ticket) =>
                ticket.baseStatus ===
                  "Resolved" ||
                ticket.baseStatus ===
                  "Closed"
            );

          const analysts =
            new Set(
              clientTickets
                .map(
                  (ticket) =>
                    ticket.owner
                )
                .filter(Boolean)
            ).size;

          const categoryValues =
            clientTickets
              .map(
                (ticket) =>
                  ticket.category
              )
              .filter(
                (
                  value
                ): value is string =>
                  Boolean(value)
              );

          const uniqueCategories =
            new Set(
              categoryValues
            ).size;

          const categoryCount =
            new Map<
              string,
              number
            >();

          categoryValues.forEach(
            (item) => {
              categoryCount.set(
                item,
                (categoryCount.get(
                  item
                ) ?? 0) + 1
              );
            }
          );

          const topCategory =
            Array.from(
              categoryCount.entries()
            ).sort(
              (a, b) =>
                b[1] - a[1]
            )[0]?.[0] ?? "—";

          const resolutionTimes = clientTickets
            .map(ticketResolutionMinutes)
            .filter((value): value is number => value !== null);

          const averageResolutionMinutes =
            resolutionTimes.length > 0
              ? Math.round(
                  resolutionTimes.reduce(
                    (
                      total,
                      value
                    ) =>
                      total +
                      value,
                    0
                  ) /
                    resolutionTimes.length
                )
              : null;

          let attentionLevel:
            AttentionLevel =
            "normal";

          if (
            criticalTickets.length >=
              2 ||
            openTickets.length >= 5
          ) {
            attentionLevel =
              "alto";
          } else if (
            criticalTickets.length >=
              1 ||
            stoppedTickets.length >=
              1 ||
            openTickets.length >= 3
          ) {
            attentionLevel =
              "atencao";
          }

          return {
            client,

            total:
              clientTickets.length,

            open:
              openTickets.length,

            critical:
              criticalTickets.length,

            stopped:
              stoppedTickets.length,

            resolved:
              resolvedTickets.length,

            analysts,

            categories:
              uniqueCategories,

            topCategory,

            averageResolutionMinutes,
            measuredResolutionTimes: resolutionTimes.length,

            attentionLevel,
          };
        }
      );

    return result.sort(
      (a, b) => {
        if (
          b.critical !==
          a.critical
        ) {
          return (
            b.critical -
            a.critical
          );
        }

        if (
          b.open !==
          a.open
        ) {
          return (
            b.open -
            a.open
          );
        }

        return (
          b.total -
          a.total
        );
      }
    );
  }, [tableTickets]);

  const clientRiskSummary = {
    high: clients.filter(item => item.attentionLevel === "alto").length,
    moderate: clients.filter(item => item.attentionLevel === "atencao").length,
  };
  const closed = analysisFor("closed-events").closed;
  const highAttention = openedFor("high-attention").filter(ticket => isOpen(ticket) && normalize(ticket.urgency) === "critica");
  const attention = openedFor("attention").filter(ticket => isOpen(ticket) && normalize(ticket.urgency) !== "critica"
    && (normalize(ticket.urgency) === "alta" || ticket.baseStatus === "Stopped"));

  const performanceCards = performanceSeries.map(series => {
    const key = "performance-" + series.key;
    const analysis = analysisFor(key);
    const current = series.key === "response" ? analysis.responseSla.measuredTickets
      : series.key === "solution" ? analysis.solutionSla.measuredTickets : analysis.opened.currentTickets;
    const value = series.key === "response" ? analysis.responseSla.percentage
      : series.key === "solution" ? analysis.solutionSla.percentage : resolutionRate(current);
    const prior = series.key === "response" ? calculateTimestampSla(analysis.opened.previousTickets, "response").percentage
      : series.key === "solution" ? calculateTimestampSla(analysis.resolved.previousTickets, "solution").percentage
        : resolutionRate(analysis.opened.previousTickets);
    const difference = value !== null && prior !== null ? Math.round((value - prior) * 10) / 10 : null;
    return { key, title: series.name, value, difference, current };
  });

  const resolutionTickets = openedFor("resolution-rate");
  const developedTickets = openedFor("development-linked").filter(ticket => ticket.azureWorkItem);
  const development = taskSummary(developedTickets);
  const presentationSla = analysisFor("presentation-sla").solutionSla;
  const presentedBugs = openedFor("presentation-bugs").filter(isBug);
  const presentedTasks = openedFor("presentation-tasks").filter(hasTask);
  const presentedOpenings = openedFor("presentation-opened");
  const presentedPending = analysisFor("presentation-pending").pending;
  const solvedInPeriod = measuredResolutions(analysisFor("average-solution").resolved.currentTickets);

  const processTickets = openedFor("process-demand");
  const processBugs = openedFor("process-bugs").filter(isBug);
  const processSummaryTickets = openedFor("process-summary");
  const topProcess = groupChartData(processSummaryTickets, classifyExecutiveProcess, 8)[0];
  const topBugProcess = groupChartData(processSummaryTickets.filter(isBug), classifyExecutiveProcess, 8)[0];
  const statusTasks = taskSummary(openedFor("development-states"));
  const developmentSummary = taskSummary(openedFor("development-summary"));
  const pendingDiscussion = analysisFor("pending-discussion").pending;
  const pendingStatus = analysisFor("pending-summary-status");
  const conclusion = analysisFor("summary-conclusion");
  const conclusionRows = conclusion.opened.currentTickets;
  const conclusionTasks = taskSummary(conclusionRows);
  const conclusionSolution = measuredResolutions(conclusion.resolved.currentTickets);
  const conclusionProcess = groupChartData(conclusionRows, classifyExecutiveProcess, 8)[0];

  const byClient = openedFor("participation");
  const byCategory = openedFor("category-distribution");
  const byOwner = openedFor("owner-volume");
  const byStatus = openedFor("ticket-status");
  const insights = analysisFor("executive-insights");
  const insightRows = insights.opened.currentTickets;
  const insightOpen = insightRows.filter(isOpen);
  const topCategory = groupChartData(insightRows, categoryName, Infinity)[0];
  const executiveInsights = [
    topCategory ? topCategory.name + " concentra " + Math.round(topCategory.value / insightRows.length * 100) + "% das aberturas." : "Sem aberturas no intervalo.",
    insightOpen.length + " atendimento(s) do período ainda estão abertos, incluindo " + insightOpen.filter(ticket => normalize(ticket.urgency) === "critica").length + " crítico(s).",
    insightRows.filter(ticket => !ticket.owner?.trim()).length + " abertura(s) sem responsável informado.",
    "Primeiro contato em " + formatSlaPercent(insights.firstCall.percentage) + " das resoluções medidas.",
    insights.reopened.length + " atendimento(s) com reabertura registrada no período.",
    insightRows.filter(ticket => (ticket.ownerHandoffs ?? 0) >= 3).length + " atendimento(s) do período com três ou mais trocas de responsável.",
    "CSAT de " + formatSlaPercent(insights.csat.percentage) + " em " + insights.csat.measured + " resposta(s) recebidas no intervalo.",
  ];

  /* =======================================================
     DRILL-DOWN
  ======================================================= */

  function showTickets(
    title: string,
    list: Ticket[],
    subtitle?: string
  ) {
    setSelectedTicket(null);
    setDrilldownQuery("");
    setDrilldownStatus("all");

    setDrilldown({
      title,
      subtitle,
      tickets: list,
    });
  }

  function inspectCard(key: string, title: string, rows: Ticket[], detail?: string) {
    const range = formatCoordinationRange(periods.rangeFor(key));
    showTickets(title, rows, detail ? detail + " · " + range : range);
  }

  /* =======================================================
     LIMPAR FILTROS
  ======================================================= */

  function clearFilters() {
    setSelectedClient("");
    setCategory("");
    setStatus("");
    setOwner("");
    setExecutiveArea("");
    setBusinessArea("");
  }

  async function copyTicketNumber(
    ticket: Ticket
  ) {
    try {
      await navigator.clipboard.writeText(
        String(ticket.movideskId)
      );

      setCopyMessage(
        `Ticket #${ticket.movideskId} copiado.`
      );
    } catch {
      setCopyMessage(
        "Não foi possível copiar o número do ticket."
      );
    }
  }

  async function copyTicketSummary(
    ticket: Ticket
  ) {
    const text = [
      `Ticket #${ticket.movideskId}`,
      ticket.subject,
      `Cliente: ${ticket.client ?? "—"}`,
      `Solicitante: ${ticket.contact ?? "—"}`,
      `Responsável: ${ticket.owner ?? "—"}`,
      `Squad: ${(ticket.ownerTeam ?? ticket.team) ?? "—"}`,
      `Categoria: ${ticket.category ?? "—"}`,
      `Causa: ${ticket.cause ?? "—"}`,
      `Serviço: ${ticket.service ?? "—"}`,
      `Urgência: ${ticket.urgency ?? "—"}`,
      `Status: ${ticket.status}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(
        text
      );

      setCopyMessage(
        "Resumo do atendimento copiado."
      );
    } catch {
      setCopyMessage(
        "Não foi possível copiar o resumo."
      );
    }
  }

  function openMovideskTicket(
    ticket: Ticket
  ) {
    const url =
      `https://suporte.aliare.co/Ticket/Edit/${ticket.movideskId}`;

    window.open(
      url,
      "_blank",
      "noopener,noreferrer"
    );
  }

  /* =======================================================
     LOADING / ERROR
  ======================================================= */

  if (loading || (error && tickets.length === 0)) {
    return (
      <AsyncState
        status={loading ? "loading" : "error"}
        data={tickets}
        error={error}
        loading={<ContentState kind="loading" title="Carregando visão executiva" minHeight={360} />}
      >
        {() => null}
      </AsyncState>
    );
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <Box className="techlead-executive-clients" sx={{ width: "100%", minWidth: 0, maxWidth: "100%", boxSizing: "border-box" }}>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 9mm; }
          html, body.client-pdf-export { background: white !important; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          body.client-pdf-export .MuiDrawer-root,
          body.client-pdf-export #global-user-controls,
          body.client-pdf-export main > div:first-of-type,
          body.client-pdf-export .client-print-hidden,
          body.client-pdf-export button { display: none !important; }
          body.client-pdf-export main { margin: 0 !important; padding: 0 !important; overflow: visible !important; }
          body.client-pdf-export main > div:last-child { width: 100% !important; max-width: none !important; }
          body.client-pdf-export .techlead-executive-clients { width: 100% !important; max-width: none !important; color: #111827; }
          body.client-pdf-export .MuiCard-root { box-shadow: none !important; overflow: visible !important; }
          body.client-pdf-export [data-kpi-grid] { grid-template-columns: repeat(3,minmax(0,1fr)) !important; gap: 8px !important; }
          body.client-pdf-export [data-kpi-card] { break-inside: avoid; }
          body.client-pdf-export .client-print-page { break-inside: auto; margin-top: 12px; }
          body.client-pdf-export svg { max-width: 100% !important; overflow: visible !important; }
          body.client-pdf-export .MuiTableContainer-root { overflow: visible !important; max-height: none !important; }
        }
      `}</style>
      {/* =================================================
          CABEÇALHO
      ================================================= */}

      {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
      <Stack direction="row" spacing={2} sx={{ alignItems: "center", mb: 2.5, flexWrap: "wrap" }}>
        {selectedClient && (
          <Avatar variant="rounded" sx={{ width: 64, height: 64, bgcolor: aliareColors.greenDark, color: "white", fontSize: "1.1rem", fontWeight: 900, boxShadow: "0 10px 28px rgba(0,91,73,.22)" }}>
            {clientInitials(selectedClient)}
          </Avatar>
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <PageHeader
            eyebrow="Carteira"
            title={selectedClient || "Clientes"}
            description={selectedClient ? "Painel executivo do cliente: atendimento, SLA, demanda e desenvolvimento" : "Resultados da carteira, qualidade do atendimento e acompanhamento do desenvolvimento"}
            meta={<>{scopedTickets.length} abertura(s) no período geral · {formatCoordinationRange(periods.general)}</>}
            action={<Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" } }}>
              {periods.generalControl}
              <Button className="client-print-hidden" variant="contained" startIcon={<PictureAsPdfOutlined />}
                disabled={exportingPresentation} onClick={() => void exportClientPresentation()}>
                {exportingPresentation ? "Gerando PDF..." : "Exportar PDF"}
              </Button>
            </Stack>}
          />
        </Box>
      </Stack>


      {/* Seleção rápida do cliente; critérios adicionais permanecem disponíveis sem ocupar a tela. */}
      <Card className="client-print-hidden" elevation={0} sx={{border:"1px solid",borderColor:"divider",borderRadius:2.5,mb:2}}>
        <CardContent sx={{px:{xs:2,md:2.5},py:1.75,"&:last-child":{pb:1.75}}}>
          <Box sx={{
            display:"grid",
            gridTemplateColumns:{
              xs:"minmax(0,1fr)",
              md:"minmax(240px, .85fr) minmax(0, 1.15fr)",
              xl:"minmax(260px, .8fr) minmax(0, 1.2fr)"
            },
            gap:{xs:1.4,md:1.7},alignItems:"end",minWidth:0
          }}>
            <Box sx={{minWidth:0,width:"100%",maxWidth:{xs:"100%",xl:620}}}>
              <Typography component="label" htmlFor="clients-client-selector" variant="caption"
                color="text.secondary" sx={{display:"block",mb:.45,ml:.15,fontSize:".7rem",fontWeight:700,lineHeight:1.2}}>
                Cliente da carteira SIMER
              </Typography>
              <Autocomplete
                id="clients-client-selector"
                sx={{"& .MuiOutlinedInput-root":{minHeight:40,borderRadius:"8px",bgcolor:"background.paper"}}}
                fullWidth size="small" options={clientOptions}
                value={selectedClient||null}
                onChange={(_,value)=>setSelectedClient(value??"")}
                noOptionsText="Nenhum cliente da carteira encontrado"
                clearText="Limpar cliente"
                openText="Mostrar clientes"
                closeText="Fechar clientes"
                slotProps={{paper:{sx:{maxWidth:"min(94vw,640px)","& .MuiAutocomplete-option":{whiteSpace:"normal",overflowWrap:"anywhere"}}}}}
                renderInput={params=><TextField {...params}
                  placeholder="Pesquise ou selecione um cliente"/>}
              />
            </Box>
            <Stack direction="row" sx={{alignItems:"center",justifyContent:"flex-end",gap:1,flexWrap:"wrap",pb:{xs:0,md:.25}}}>
              <Button size="small" variant={advancedFiltersOpen?"contained":"outlined"}
                onClick={()=>setAdvancedFiltersOpen(value=>!value)}
                endIcon={<ExpandMoreOutlined sx={{transform:advancedFiltersOpen?"rotate(180deg)":"none",transition:"transform .2s"}}/>}
                aria-expanded={advancedFiltersOpen} aria-controls="clients-advanced-filters"
                sx={{textTransform:"none",fontWeight:700,minHeight:40}}>
                {advancedFiltersOpen?"Ocultar filtros":"Mais filtros"}
                {[category,status,owner,businessArea,executiveArea].filter(Boolean).length>0
                  ? " ("+[category,status,owner,businessArea,executiveArea].filter(Boolean).length+" ativos)" : ""}
              </Button>
              {(selectedClient||category||status||owner||businessArea||executiveArea)&&
                <Button size="small" variant="text" onClick={clearFilters} sx={{textTransform:"none",minHeight:40}}>Limpar filtros da carteira</Button>}
            </Stack>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{display:"block",mt:.7,ml:.35}}>
            {selectedClient?"Exibindo somente os atendimentos de "+selectedClient:"Exibindo a carteira SIMER; selecione um cliente para apresentar seus resultados."}
          </Typography>
          {!advancedFiltersOpen&&[category,status,owner,businessArea,executiveArea].some(Boolean)&&
            <Stack direction="row" sx={{gap:.5,flexWrap:"wrap",mt:1}}>
              {[
                ["Categoria",category,()=>setCategory("")],
                ["Status",status,()=>setStatus("")],
                ["Responsável",owner,()=>setOwner("")],
                ["Área",businessArea,()=>setBusinessArea("")],
                ["Frente",executiveArea,()=>setExecutiveArea("")],
              ].filter(([,value])=>Boolean(value)).map(([label,value,reset])=>
                <Chip key={String(label)} size="small" variant="outlined" label={String(label)+": "+String(value)}
                  onDelete={reset as ()=>void} sx={{maxWidth:320}}/>)}
            </Stack>}
          <Collapse in={advancedFiltersOpen} unmountOnExit>
            <Box id="clients-advanced-filters"
              sx={{display:"grid",gridTemplateColumns:{xs:"1fr",sm:"repeat(2,minmax(0,1fr))",lg:"repeat(3,minmax(0,1fr))"},
                gap:1.5,pt:2,mt:1.5,borderTop:"1px solid",borderColor:"divider"}}>
              <TextField size="small" select fullWidth label="Categoria" value={category} onChange={e=>setCategory(e.target.value)}>
                <MenuItem value="">Todas as categorias</MenuItem>
                {categories.map(item=><MenuItem key={item} value={item}>{item}</MenuItem>)}
              </TextField>
              <TextField size="small" select fullWidth label="Status" value={status} onChange={e=>setStatus(e.target.value)}>
                <MenuItem value="">Todos os status</MenuItem>
                {statuses.map(item=><MenuItem key={item} value={item}>{item}</MenuItem>)}
              </TextField>
              <TextField size="small" select fullWidth label="Responsável" value={owner} onChange={e=>setOwner(e.target.value)}>
                <MenuItem value="">Todos os responsáveis</MenuItem>
                {owners.map(item=><MenuItem key={item} value={item}>{item}</MenuItem>)}
              </TextField>
              <TextField size="small" select fullWidth label="Área de negócio" value={businessArea} onChange={e=>setBusinessArea(e.target.value)}>
                <MenuItem value="">Todas as áreas</MenuItem>
                {businessAreas.map(item=><MenuItem key={item} value={item}>{item}</MenuItem>)}
              </TextField>
              <TextField size="small" select fullWidth label="Frente de atendimento" value={executiveArea} onChange={e=>setExecutiveArea(e.target.value)}>
                <MenuItem value="">Todas as frentes</MenuItem>
                {executiveAreas.map(item=><MenuItem key={item} value={item}>{item}</MenuItem>)}
              </TextField>
              <Box sx={{display:"flex",alignItems:"center"}}>
                <Button size="small" variant="outlined" disabled={![category,status,owner,businessArea,executiveArea].some(Boolean)}
                  onClick={()=>{setCategory("");setStatus("");setOwner("");setBusinessArea("");setExecutiveArea("");}}
                  sx={{textTransform:"none"}}>Limpar filtros adicionais</Button>
              </Box>
            </Box>
          </Collapse>
        </CardContent>
      </Card>

      <ClientMeetingInsights analysisFor={analysisFor} periods={periods} selectedClient={selectedClient} inspect={inspectCard} />

      <ClientDeliveryInsights tickets={clientOperationalTickets} periods={periods} start={generalBounds.start} end={generalBounds.end}
        onShowTickets={(title, ids, key) => {
          const selected = new Set(ids);
          inspectCard(key, title, clientOperationalTickets.filter(ticket => selected.has(ticket.id)));
        }} />

      <Box sx={{ mb: 2 }}>
        <ExecutiveSection title="Detalhamento operacional e histórico" appearance="neutral"
          subtitle="Encerramentos, categorias e atendimentos que exigem acompanhamento">
          <Box className="clients-closure-summary" sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", md: "minmax(280px,360px) minmax(0,1fr)" }, gap: 2, mb: 2, alignItems: "center" }}>
            <ExecutiveKpiCard title="Fechados no período" value={closed.length} subtitle="Encerramento administrativo"
              info="Contagem de tickets pela data de encerramento no Movidesk." footer={periods.control("closed-events", "Fechados no período")}
              onClick={() => inspectCard("closed-events", "Fechados no período", closed)} />
            <Box>
              <Typography sx={{ fontWeight: 800, mb: .5 }}>Encerramentos administrativos</Typography>
              <Typography variant="body2" color="text.secondary">
                {closed.length} atendimento(s) encerrado(s) no intervalo de {formatCoordinationRange(periods.rangeFor("closed-events"))}.
                {" "}A resolução e o encerramento podem ocorrer em datas diferentes no mesmo chamado.
              </Typography>
            </Box>
          </Box>
          <SelectableLines title="Evolução por tipo de atendimento" description="As cinco categorias com mais aberturas no intervalo e as demais agrupadas."
            action={periods.control("category-trend", "Evolução por tipo de atendimento")}
            series={categorySeries} data={categoryTimeline.map(bucket => ({
              month: bucket.month, label: bucket.label,
              ...Object.fromEntries([...bucket.groups].map(([key, rows]) => [key, rows.length])),
            }))}
            onInspect={(month, key) => {
              const bucket = categoryTimeline.find(row => row.month === month);
              if (bucket) inspectCard("category-trend", (categorySeries.find(series => series.key === key)?.name ?? "Atendimentos") + " · " + bucket.label,
                bucket.groups.get(key) ?? []);
            }} />
          <KpiGrid sx={{ mt: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(2,minmax(0,1fr))" } }}>
            <ExecutiveKpiCard title="Alta atenção" value={highAttention.length} subtitle="Aberturas críticas que continuam pendentes"
              info="Tickets com urgência Crítica, abertos no intervalo e ainda pendentes." accent={semanticChartColors.overdue}
              footer={periods.control("high-attention", "Alta atenção")}
              onClick={() => inspectCard("high-attention", "Atendimentos em alta atenção", highAttention)} />
            <ExecutiveKpiCard title="Em atenção" value={attention.length} subtitle="Aberturas de urgência alta ou paradas"
              info="Tickets pendentes abertos no intervalo, com urgência Alta ou status Parado. Críticos entram em Alta atenção."
              accent={semanticChartColors.attention} footer={periods.control("attention", "Em atenção")}
              onClick={() => inspectCard("attention", "Atendimentos em atenção", attention)} />
          </KpiGrid>
        </ExecutiveSection>
      </Box>

      <Box sx={{ mb: 2 }}>
        <ExecutiveSection appearance="neutral" title="Tendência de desempenho"
          subtitle="SLA pelas aberturas e resoluções. Taxa de resolução pela situação atual dos chamados abertos no intervalo.">
          <KpiGrid sx={{ mb: 2, gridTemplateColumns: { xs: "1fr", sm: "repeat(3,minmax(0,1fr))" } }}>
            {performanceCards.map(metric => <ExecutiveKpiCard key={metric.key} title={metric.title}
              value={formatSlaPercent(metric.value)}
              subtitle={metric.current.length + " registro(s) na base" + (metric.difference === null ? "" :
                " · " + (metric.difference > 0 ? "+" : "") + metric.difference.toLocaleString("pt-BR") + " p.p. no comparativo")}
              info={"Comparação com " + formatCoordinationRange(analysisFor(metric.key).previousRange) + "."}
              footer={periods.control(metric.key, metric.title)}
              onClick={() => inspectCard(metric.key, metric.title, metric.current)} />)}
          </KpiGrid>
          <SelectableLines embedded percent title="Séries de desempenho"
            description="Medições agrupadas conforme a duração do intervalo."
            action={periods.control("performance-trend", "Séries de desempenho")}
            data={performanceTimeline.map(row => ({
              month: row.month, label: row.label, response: row.response.percentage,
              solution: row.solution.percentage, resolution: resolutionRate(row.resolution),
            }))}
            series={performanceSeries}
            onInspect={(month, key) => {
              const row = performanceTimeline.find(item => item.month === month);
              if (!row) return;
              const rows = key === "response" ? row.response.measuredTickets : key === "solution" ? row.solution.measuredTickets : row.resolution;
              inspectCard("performance-trend", "Desempenho · " + row.label, rows);
            }} />
        </ExecutiveSection>
      </Box>

      <Box sx={{ mb: 2 }}>
        <ExecutiveSection title="Indicadores complementares do intervalo" appearance="neutral"
          subtitle={selectedClient || "Carteira SIMER"}>
          <KpiGrid sx={{ gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))" } }}>
            <ExecutiveKpiCard title="Taxa de resolução" value={formatSlaPercent(resolutionRate(resolutionTickets))}
              subtitle={resolutionTickets.filter(isResolvedTicket).length + " de " + resolutionTickets.length + " aberturas resolvidas ou fechadas"}
              info="Situação atual entre os atendimentos abertos no intervalo." footer={periods.control("resolution-rate", "Taxa de resolução")}
              onClick={() => inspectCard("resolution-rate", "Aberturas já resolvidas ou fechadas", resolutionTickets.filter(isResolvedTicket))} />
            <ExecutiveKpiCard title="Desenvolvimento" value={development.tasks.length}
              subtitle={development.tasks.filter(task => task.workItemType === "Correção Clientes").length + " correções · " +
                development.tasks.filter(task => task.workItemType === "Evolução").length + " evoluções"}
              info="Work Items distintos do Azure vinculados a atendimentos abertos no intervalo."
              footer={periods.control("development-linked", "Desenvolvimento")}
              onClick={() => inspectCard("development-linked", "Atendimentos com vínculo no Azure", developedTickets)} />
          </KpiGrid>
        </ExecutiveSection>
      </Box>

      <Box sx={{ display: "grid", minWidth: 0, gap: 2, mb: 2 }} className="client-print-page">
        <ExecutiveSection appearance="neutral" title="Resumo executivo da carteira">
          <KpiGrid sx={{ gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" } }}>
            {[
              { key: "presentation-opened", title: "Atendimentos", value: presentedOpenings.length, detail: "Aberturas no intervalo", rows: presentedOpenings },
              { key: "presentation-bugs", title: "Aberturas da categoria Bug", value: presentedBugs.length, detail: presentedBugs.filter(hasTask).length + " com Task", rows: presentedBugs },
              { key: "presentation-tasks", title: "Com Task", value: presentedTasks.length, detail: "Aberturas vinculadas ao desenvolvimento", rows: presentedTasks },
              { key: "presentation-pending", title: "Pendências públicas das aberturas", value: presentedPending.length, detail: "Chamados do período ainda pendentes", rows: presentedPending },
              { key: "presentation-sla", title: "SLA de solução no resumo", value: formatSlaPercent(presentationSla.percentage), detail: presentationSla.within + " de " + presentationSla.measured + " medidos", rows: presentationSla.measuredTickets },
              { key: "average-solution", title: "Tempo médio de solução", value: formatMinutes(solvedInPeriod.averageMinutes), detail: solvedInPeriod.tickets.length + " resoluções com tempo medido", rows: solvedInPeriod.tickets },
            ].map(metric => <ExecutiveKpiCard key={metric.key} title={metric.title} value={metric.value} subtitle={metric.detail}
              footer={periods.control(metric.key, metric.title)} onClick={() => inspectCard(metric.key, metric.title, metric.rows)} />)}
          </KpiGrid>
        </ExecutiveSection>

        <ExecutiveSection appearance="neutral" title="Demanda e recorrência">
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, gap: 2 }}>
            <SelectableHorizontalBars title="Atendimentos por processo" description="Aberturas por processo."
              action={periods.control("process-demand", "Atendimentos por processo")}
              parts={chartParts(groupChartData(processTickets, classifyExecutiveProcess, Infinity))}
              onInspect={name => inspectCard("process-demand", "Processo · " + name, processTickets.filter(ticket => classifyExecutiveProcess(ticket) === name))} />
            <SelectableHorizontalBars title="Bugs por processo" description="Aberturas da categoria Bug por processo."
              action={periods.control("process-bugs", "Bugs por processo")}
              parts={chartParts(groupChartData(processBugs, classifyExecutiveProcess, Infinity))}
              onInspect={name => inspectCard("process-bugs", "Bugs · " + name, processBugs.filter(ticket => classifyExecutiveProcess(ticket) === name))} />
          </Box>
          <ClientPeriodNote title="Processos mais acionados" action={periods.control("process-summary", "Processos mais acionados")}>
            {topProcess ? topProcess.name + " reuniu " + topProcess.value + " abertura(s). " : "Sem processos no intervalo. "}
            {topBugProcess ? topBugProcess.name + " liderou na categoria Bug, com " + topBugProcess.value + " chamado(s)." : "Sem aberturas da categoria Bug no intervalo."}
          </ClientPeriodNote>
        </ExecutiveSection>

        <ExecutiveSection appearance="neutral" title="Entregas e desenvolvimento">
          <SelectableDonut title="Status das Tasks vinculadas" description="Situação atual das Tasks ligadas aos chamados abertos no intervalo."
            action={periods.control("development-states", "Status das Tasks vinculadas")}
            parts={chartParts(groupChartData(statusTasks.representatives, taskStatusGroup, Infinity))}
            onInspect={name => {
              const keys = new Set(statusTasks.representatives.filter(ticket => taskStatusGroup(ticket) === name).map(taskId));
              inspectCard("development-states", "Tasks · " + name, statusTasks.tickets.filter(ticket => keys.has(taskId(ticket))));
            }} />
          <ClientPeriodNote title="Vínculos de desenvolvimento" action={periods.control("development-summary", "Vínculos de desenvolvimento")}>
            {developmentSummary.representatives.length} Task(s) ligadas aos chamados abertos no intervalo.
            {" "}{developmentSummary.tasks.filter(task => task.deliveredVersion?.trim()).length} com versão registrada,
            {" "}{developmentSummary.tasks.filter(task => task.prioritized).length} priorizada(s) e
            {" "}{developmentSummary.tasks.filter(task => task.blockedProcess).length} com processo bloqueado.
          </ClientPeriodNote>
        </ExecutiveSection>

        <ExecutiveSection appearance="neutral" title="Pendências e encaminhamentos">
          <SelectableDonut title="Status das pendências no resumo" description="Situação atual dos chamados públicos do intervalo."
            action={periods.control("pending-summary-status", "Status das pendências no resumo")}
            parts={chartParts(pendingStatus.pendingByStatus)}
            onInspect={name => inspectCard("pending-summary-status", "Pendências · " + name, pendingStatus.pendingByStatus.find(row => row.name === name)?.tickets ?? [])} />
          <ClientPeriodNote title="Pontos de atenção" action={periods.control("pending-discussion", "Pontos de atenção")}>
            {pendingDiscussion.length} chamados públicos abertos no período continuam pendentes.
            {" "}{pendingDiscussion.filter(isBug).length} classificados como Bug e
            {" "}{pendingDiscussion.filter(ticket => normalize(ticket.justification).includes("cliente")).length} com justificativa relacionada ao cliente.
          </ClientPeriodNote>
        </ExecutiveSection>

        <ExecutiveSection appearance="neutral" title="Conclusão executiva" action={periods.control("summary-conclusion", "Conclusão executiva")}>
          <Typography variant="body2" sx={{ lineHeight: 1.65 }}>
            {conclusionRows.length} aberturas e {conclusion.resolved.current} resoluções no intervalo de {formatCoordinationRange(conclusion.range)}.
            {" "}SLA de solução de {formatSlaPercent(conclusion.solutionSla.percentage)} e tempo médio de {formatMinutes(conclusionSolution.averageMinutes)}
            {" "}entre as {conclusionSolution.tickets.length} resoluções com tempo identificado.
          </Typography>
          <Typography variant="body2" sx={{ lineHeight: 1.65, mt: 1 }}>
            {conclusion.pending.length} pendências públicas entre os chamados abertos no intervalo.
            {" "}{conclusion.bug.current} chamados classificados como Bug e {conclusionTasks.representatives.length} Tasks vinculadas.
            {conclusionProcess ? " O processo mais acionado foi " + conclusionProcess.name + ", com " + conclusionProcess.value + " abertura(s)." : ""}
          </Typography>
        </ExecutiveSection>
      </Box>

      <Box sx={{ mb: 2 }}>
        <ExecutiveSection appearance="neutral" title="Distribuições complementares da carteira">
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, gap: 2, mb: 2 }}>
            {!selectedClient && <SelectableDonut title="Participação por cliente" description="Distribuição dos atendimentos abertos no período."
              action={periods.control("participation", "Participação por cliente")}
              parts={chartParts(groupChartData(byClient, clientName, Infinity))}
              onInspect={name => inspectCard("participation", "Cliente · " + name, byClient.filter(ticket => clientName(ticket) === name))} />}
            <SelectableDonut title="Atendimentos por categoria" description="Categoria atual dos chamados abertos no intervalo."
              action={periods.control("category-distribution", "Atendimentos por categoria")}
              parts={chartParts(groupChartData(byCategory, categoryName, Infinity))}
              onInspect={name => inspectCard("category-distribution", "Categoria · " + name, byCategory.filter(ticket => categoryName(ticket) === name))} />
            <SelectableDonut title="Situação dos atendimentos" description="Situação atual dos chamados abertos no intervalo."
              action={periods.control("ticket-status", "Situação dos atendimentos")}
              parts={chartParts(groupChartData(byStatus, statusName, Infinity))}
              onInspect={name => inspectCard("ticket-status", name, byStatus.filter(ticket => statusName(ticket) === name))} />
            <Box sx={{ minWidth: 0, gridColumn: selectedClient ? "1 / -1" : "auto" }}>
              <SelectableHorizontalBars title="Volume por responsável" description="Aberturas, agrupadas pelo responsável atual."
                action={periods.control("owner-volume", "Volume por responsável")}
                parts={chartParts(groupChartData(byOwner, ownerName, Infinity))}
                onInspect={name => inspectCard("owner-volume", "Responsável · " + name, byOwner.filter(ticket => ownerName(ticket) === name))} />
            </Box>
          </Box>
          <ExecutiveSection title="Insights complementares" action={periods.control("executive-insights", "Insights complementares")} compact>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "1fr 1fr" }, gap: 1.25 }}>
              {executiveInsights.map(insight => <Typography key={insight} variant="body2" sx={{ p: 1.3, borderRadius: 1.5, bgcolor: "action.hover" }}>
                {insight}
              </Typography>)}
            </Box>
          </ExecutiveSection>
        </ExecutiveSection>
      </Box>

      {/* =================================================
          SEM DADOS
      ================================================= */}

      {scopedTickets.length ===
        0 && (
        <Alert
          severity="info"
          sx={{
            mb: 2,
            borderRadius: 2,
          }}
        >
          Nenhum atendimento aberto no período geral {formatCoordinationRange(periods.general)}.
        </Alert>
      )}

      {/* =================================================
          TABELA
      ================================================= */}

      <Card
        elevation={0}
        sx={{
          border:
            "1px solid",

          borderColor:
            "divider",

          borderRadius:
            2.25,

          overflow:
            "hidden",

          backgroundColor:
            "background.paper",

          boxShadow:
            "0 1px 2px rgba(16,24,40,0.035)",
        }}
      >
        <CardContent
          sx={{
            py: 1.25,
            px: 2,

            "&:last-child": {
              pb: 1.25,
            },
          }}
        >
          <Stack
            direction={{
              xs: "column",
              sm: "row",
            }}
            spacing={1}
            sx={{
              justifyContent:
                "space-between",

              alignItems: {
                xs: "flex-start",
                sm: "center",
              },
            }}
          >
            <Box>
              <Typography
        sx={{
          fontWeight: 800,
                  fontSize:
                    "1.05rem",
                }}
              >
                Análise por Cliente
              </Typography>

              <Typography
                variant="caption"
                color="text.secondary"
              >
                Clique nos clientes e indicadores para investigar
              </Typography>
            </Box>

            <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: "wrap", alignItems: "center" }}>
              <Chip size="small" variant="outlined" label={clients.length + " cliente(s)"} />
              {periods.control("client-table", "Análise por Cliente")}
            </Stack>
          </Stack>
          <Stack direction="row" useFlexGap sx={{ gap: .75, flexWrap: "wrap", mt: 1 }}>
            <StatusPill tone={clientRiskSummary.high ? "error" : "neutral"} label={clientRiskSummary.high + " cliente(s) com risco alto"} />
            <StatusPill tone={clientRiskSummary.moderate ? "warning" : "neutral"} label={clientRiskSummary.moderate + " cliente(s) em atenção"} />
          </Stack>
        </CardContent>

        <TableContainer>
          <Table size="small">
            <TableHead
              sx={{
                backgroundColor:
                  "background.paper",

                "& .MuiTableCell-root":
                  {
                    color:
                      "text.secondary",

                    fontSize:
                      "0.72rem",

                    letterSpacing:
                      "0.02em",

                    borderBottomColor:
                      "divider",
                  },
              }}
            >
              <TableRow>
                <TableCell>
                  <strong>
                    Cliente
                  </strong>
                </TableCell>

                <TableCell>
                  <strong>
                    Situação
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Total
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Abertos
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Críticos
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Parados
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Resolvidos
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Analistas
                  </strong>
                </TableCell>

                <TableCell align="right">
                  <strong>
                    Categorias
                  </strong>
                </TableCell>

                <TableCell>
                  <strong>
                    Principal assunto
                  </strong>
                </TableCell>

                <TableCell align="right" sx={{ minWidth: 145, whiteSpace: "nowrap" }}>
                  <strong>
                    Tempo médio de solução
                  </strong>
                </TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {clients.slice(clientsPage * 10, clientsPage * 10 + 10).map(
                (client) => {
                  const ticketsOfClient =
                    tableTickets.filter(
                      (ticket) =>
                        (ticket.client ??
                          "Sem cliente") ===
                        client.client
                    );

                  return (
                    <TableRow
                      key={
                        client.client
                      }
                      hover
                    >
                      <TableCell>
                        <Button
                          size="small"
                          variant="text"
                          title={
                            client.client
                          }
                          onClick={() =>
                            inspectCard("client-table", client.client, ticketsOfClient)
                          }
                          sx={{
                            p: 0,

                            minWidth:
                              0,

                            maxWidth:
                              220,

                            fontWeight:
                              700,

                            textTransform:
                              "none",

                            justifyContent:
                              "flex-start",

                            overflow:
                              "hidden",

                            whiteSpace:
                              "nowrap",

                            textOverflow:
                              "ellipsis",

                            display:
                              "block",

                            color:
                              aliareColors.greenDark,

                            "&:hover": {
                              backgroundColor:
                                "transparent",

                              color:
                                aliareColors.green,
                            },
                          }}
                        >
                          {
                            client.client
                          }
                        </Button>
                      </TableCell>

                      <TableCell>
                        <AttentionChip
                          level={
                            client.attentionLevel
                          }
                        />
                      </TableCell>

                      <ClickableNumber
                        value={
                          client.total
                        }
                        onClick={() =>
                          inspectCard("client-table",
                            `${client.client} - Todos`,
                            ticketsOfClient
                          )
                        }
                      />

                      <ClickableNumber
                        value={
                          client.open
                        }
                        onClick={() =>
                          inspectCard("client-table",
                            `${client.client} - Abertos`,
                            ticketsOfClient.filter(
                              isOpen
                            )
                          )
                        }
                      />

                      <ClickableNumber
                        value={
                          client.critical
                        }
                        severity={
                          client.critical >
                          0
                            ? "error"
                            : "default"
                        }
                        onClick={() =>
                          inspectCard("client-table",
                            `${client.client} - Críticos`,

                            ticketsOfClient.filter(
                              (ticket) =>
                                isOpen(
                                  ticket
                                ) &&
                                normalize(
                                  ticket.urgency
                                ) ===
                                  "critica"
                            )
                          )
                        }
                      />

                      <ClickableNumber
                        value={
                          client.stopped
                        }
                        severity={
                          client.stopped >
                          0
                            ? "warning"
                            : "default"
                        }
                        onClick={() =>
                          inspectCard("client-table",
                            `${client.client} - Parados`,

                            ticketsOfClient.filter(
                              (ticket) =>
                                ticket.baseStatus ===
                                "Stopped"
                            )
                          )
                        }
                      />

                      <ClickableNumber
                        value={
                          client.resolved
                        }
                        severity="success"
                        onClick={() =>
                          inspectCard("client-table",
                            `${client.client} - Resolvidos`,

                            ticketsOfClient.filter(
                              (ticket) =>
                                ticket.baseStatus ===
                                  "Resolved" ||
                                ticket.baseStatus ===
                                  "Closed"
                            )
                          )
                        }
                      />

                      <TableCell align="right">
                        {
                          client.analysts
                        }
                      </TableCell>

                      <TableCell align="right">
                        {
                          client.categories
                        }
                      </TableCell>

                      <TableCell>
                        <Chip
                          size="small"
                          label={
                            client.topCategory
                          }
                          title={
                            client.topCategory
                          }
                          variant="outlined"
                          sx={{
                            maxWidth:
                              180,

                            "& .MuiChip-label":
                              {
                                overflow:
                                  "hidden",

                                textOverflow:
                                  "ellipsis",

                                whiteSpace:
                                  "nowrap",
                              },
                          }}
                        />
                      </TableCell>

                      <TableCell align="right" sx={{ minWidth: 145, whiteSpace: "nowrap" }} title={`${client.measuredResolutionTimes} ticket(s) com tempo de solução mensurável`}>
                        {formatMinutes(
                          client.averageResolutionMinutes
                        )}
                      </TableCell>
                    </TableRow>
                  );
                }
              )}

              {clients.length ===
                0 && (
                <TableRow>
                  <TableCell
                    colSpan={11}
                    align="center"
                  >
                    <Box
                      sx={{
                        py: 4,
                      }}
                    >
                      <Typography
                      sx={{ fontWeight: 700 }}
                      >
                        Nenhum cliente encontrado
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                      >
                        Altere o período, o cliente ou a categoria.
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
                count={clients.length}
                page={Math.min(clientsPage, Math.max(0, Math.ceil(clients.length / 10) - 1))}
                onPageChange={(_event, value) => setClientsPage(value)}
                rowsPerPage={10}
                rowsPerPageOptions={[10]}
                labelRowsPerPage="Itens por página"
                labelDisplayedRows={({ from, to, count }) => `${from}–${to} de ${count}`}
                showFirstButton
                showLastButton
              />
      </Card>

      {/* =================================================
          NOTA
      ================================================= */}

      <Alert
        severity="info"
        sx={{
          mt: 2,
          borderRadius: 2,
          py: 0.25,

          "& .MuiAlert-message":
            {
              fontSize:
                "0.82rem",
            },
        }}
      >
        Esta visão combina resultados operacionais do Movidesk com Correções e Evoluções do Azure DevOps.
        Os sinais de desenvolvimento apoiam o acompanhamento da carteira e não representam, por si só, uma medição contratual de SLA.
      </Alert>

      {/* DRAWER - VISÃO GERENCIAL DO RECORTE */}
      <Drawer anchor="right" open={Boolean(drilldown) && !selectedTicket} onClose={() => setDrilldown(null)}
        slotProps={{paper:{sx:{...detailDrawerPaperSx,width:{xs:"100%",sm:620,md:680},maxWidth:"100vw"}}}}>
        {drilldown && (() => {
          const all = drilldown.tickets;
          const openCount = all.filter(ticket => isOperationallyOpen(ticket)).length;
          const resolvedCount = all.length - openCount;
          const bugCount = all.filter(ticket => /bug/i.test(ticket.category ?? "")).length;
          const filtered = all.filter(ticket => {
            if (drilldownStatus === "open" && !isOperationallyOpen(ticket)) return false;
            if (drilldownStatus === "resolved" && isOperationallyOpen(ticket)) return false;
            const query = drilldownQuery.trim().toLocaleLowerCase("pt-BR");
            return !query || [ticket.movideskId,ticket.subject,ticket.owner,ticket.status,ticket.category,ticket.service,ticket.client].some(value => String(value ?? "").toLocaleLowerCase("pt-BR").includes(query));
          });
          return <Box sx={{display:"flex",flexDirection:"column",height:"100%",minHeight:0}}>
            <Box sx={{p:{xs:2,sm:3},pb:2,borderBottom:"1px solid",borderColor:"divider",background:"linear-gradient(125deg,rgba(16,185,129,.09),transparent 72%)"}}>
              <Stack direction="row" spacing={2} sx={{justifyContent:"space-between",alignItems:"flex-start"}}>
                <Box sx={{minWidth:0}}>
                  <Typography variant="overline" color="success.main" sx={{fontWeight:900,letterSpacing:1.1}}>Análise de carteira · Clientes</Typography>
                  <Typography variant="h6" sx={{fontWeight:900,lineHeight:1.3,mt:.5}}>{drilldown.title}</Typography>
                  {drilldown.subtitle && <Typography variant="body2" color="text.secondary" sx={{mt:.5}}>{drilldown.subtitle}</Typography>}
                </Box>
                <IconButton onClick={() => setDrilldown(null)} aria-label="Fechar painel"><CloseOutlined /></IconButton>
              </Stack>
              <Box sx={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:1,mt:2.5}}>
                {[
                  {label:"Atendimentos",value:all.length,color:"primary.main"},
                  {label:"Em aberto",value:openCount,color:"warning.main"},
                  {label:"Concluídos",value:resolvedCount,color:"success.main"},
                ].map(item=><Box key={item.label} sx={{border:"1px solid",borderColor:"divider",borderRadius:2,p:1.5,backgroundColor:"background.paper"}}>
                  <Typography variant="caption" color="text.secondary">{item.label}</Typography>
                  <Typography variant="h5" sx={{fontWeight:900,color:item.color}}>{item.value}</Typography>
                </Box>)}
              </Box>
              <Stack direction="row" spacing={1} useFlexGap sx={{flexWrap:"wrap",alignItems:"center",mt:1.5}}>
                <Chip size="small" variant="outlined" label={`${bugCount} bug(s)`}/>
                <Chip size="small" variant="outlined" label={`${all.filter(ticket=>Boolean(ticket.taskNumber||ticket.azureWorkItem)).length} com Task`}/>
                <Box sx={{flex:1}}/>
                <ExportTicketsButton tickets={filtered} title={drilldown.title} subtitle={drilldown.subtitle??"Análise por cliente"}/>
              </Stack>
            </Box>
            <Box sx={{px:{xs:2,sm:3},py:2,borderBottom:"1px solid",borderColor:"divider"}}>
              <TextField fullWidth size="small" placeholder="Buscar ticket, assunto, analista, serviço..." value={drilldownQuery} onChange={event=>setDrilldownQuery(event.target.value)}
                slotProps={{input:{startAdornment:<InputAdornment position="start"><SearchOutlined fontSize="small"/></InputAdornment>}}}/>
              <Stack direction="row" spacing={.75} sx={{mt:1.25}}>
                {([{key:"all",label:"Todos"},{key:"open",label:"Em aberto"},{key:"resolved",label:"Concluídos"}] as const).map(option=>
                  <Chip key={option.key} size="small" clickable color={drilldownStatus===option.key?"primary":"default"} variant={drilldownStatus===option.key?"filled":"outlined"} label={option.label} onClick={()=>setDrilldownStatus(option.key)}/>)}
                <Box sx={{flex:1}}/>
                <Typography variant="caption" color="text.secondary" sx={{alignSelf:"center"}}>{filtered.length} de {all.length}</Typography>
              </Stack>
            </Box>
            <Box sx={{flex:1,overflowY:"auto",px:{xs:2,sm:3},py:1.5}}>
              {filtered.length===0 && <Alert severity="info">Nenhum atendimento encontrado para os filtros selecionados.</Alert>}
              <Stack spacing={1.25}>
                {filtered.map(ticket=><Card key={ticket.id} variant="outlined" sx={{borderRadius:2.5,transition:"border-color .15s,background-color .15s","&:hover":{borderColor:"primary.main",backgroundColor:"action.hover"}}}>
                  <CardContent sx={{p:1.75,"&:last-child":{pb:1.75}}}>
                    <Stack direction="row" spacing={1} sx={{justifyContent:"space-between",alignItems:"center"}}>
                      <Typography variant="subtitle2" sx={{fontWeight:900}}>#{ticket.movideskId}</Typography>
                      <Stack direction="row" spacing={.5} sx={{alignItems:"center"}}>
                        <Chip size="small" color={isOperationallyOpen(ticket)?"warning":"success"} variant="outlined" label={ticket.status||"Sem status"}/>
                        <IconButton size="small" aria-label="Copiar número do ticket" onClick={()=>void copyTicketNumber(ticket)}><ContentCopyOutlined fontSize="small"/></IconButton>
                      </Stack>
                    </Stack>
                    <Typography variant="body2" sx={{fontWeight:800,mt:.7,lineHeight:1.45}}>{ticket.subject}</Typography>
                    <Stack direction="row" spacing={.6} useFlexGap sx={{flexWrap:"wrap",mt:1}}>
                      {ticket.category && <Chip size="small" label={ticket.category}/>}
                      {ticket.urgency && <Chip size="small" variant="outlined" label={ticket.urgency}/>}
                      {(ticket.taskNumber||ticket.azureWorkItem) && <Chip size="small" color="info" variant="outlined" label="Com Task"/>}
                    </Stack>
                    <Box sx={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:1,mt:1.5}}>
                      <Box><Typography variant="caption" color="text.secondary">Responsável</Typography><Typography variant="body2" sx={{fontWeight:650,overflowWrap:"anywhere"}}>{ticket.owner||"Não atribuído"}</Typography></Box>
                      <Box><Typography variant="caption" color="text.secondary">Abertura</Typography><Typography variant="body2">{formatDateTime(ticket.createdDate)}</Typography></Box>
                    </Box>
                    <Stack direction="row" spacing={1} sx={{mt:1.5}}>
                      <Button size="small" variant="contained" onClick={()=>setSelectedTicket(ticket)}>Ver detalhes</Button>
                      <Button size="small" variant="outlined" endIcon={<OpenInNewOutlined/>} onClick={()=>openMovideskTicket(ticket)}>Movidesk</Button>
                    </Stack>
                  </CardContent>
                </Card>)}
              </Stack>
            </Box>
            <Box sx={{p:1.5,borderTop:"1px solid",borderColor:"divider"}}>
              <Button size="small" fullWidth variant="outlined" onClick={()=>navigate("/tickets")}>Abrir central de Tickets</Button>
            </Box>
          </Box>;
        })()}
      </Drawer>

      {/* =================================================
          DRAWER - DETALHE DO TICKET
      ================================================= */}

      <Drawer
        anchor="right"
        open={Boolean(
          selectedTicket
        )}
        onClose={() =>
          setSelectedTicket(
            null
          )
        }
      slotProps={{ paper: { sx: detailDrawerPaperSx } }}
      >
        <Box
          sx={{
            width: {
              xs: 320,
              sm: 500,
            },
            p: 2.5,
          }}
        >
          {selectedTicket && (
            <>
              <Stack
                direction="row"
                sx={{
                  justifyContent:
                    "space-between",

                  alignItems:
                    "flex-start",

                  gap: 2,
                }}
              >
                <Box>
                  <Typography
                    variant="h6"
                  sx={{ fontWeight: 800 }}
                  >
                    Ticket #
                    {
                      selectedTicket.movideskId
                    }
                  </Typography>

                  <Typography
                    variant="caption"
                    color="text.secondary"
                  >
                    {selectedTicket.protocol ??
                      "Sem protocolo"}
                  </Typography>
                </Box>

                <IconButton
                  size="small"
                  aria-label="Fechar detalhes do ticket"
                  title="Fechar"
                  onClick={() =>
                    setSelectedTicket(
                      null
                    )
                  }
                >
                  ✕
                </IconButton>
              </Stack>

              <Stack
                direction="row"
                spacing={1}
                sx={{
                  mt: 2,
                  flexWrap: "wrap",
                  gap: 0.75,
                }}
              >
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() =>
                    void copyTicketNumber(
                      selectedTicket
                    )
                  }
                >
                  Copiar número
                </Button>

                <Button
                  size="small"
                  variant="outlined"
                  onClick={() =>
                    void copyTicketSummary(
                      selectedTicket
                    )
                  }
                >
                  Copiar resumo
                </Button>

                <Button
                  size="small"
                  variant="contained"
                  onClick={() =>
                    openMovideskTicket(
                      selectedTicket
                    )
                  }
                >
                  Abrir no Movidesk ↗
                </Button>
              </Stack>

              <Divider
                sx={{
                  my: 2,
                }}
              />

              <Typography
                variant="caption"
                color="text.secondary"
              >
                Assunto
              </Typography>

              <Typography
        sx={{
          fontWeight: 700,
                  mb: 2,
                }}
              >
                {
                  selectedTicket.subject
                }
              </Typography>

              <Box
                sx={{
                  display:
                    "grid",

                  gridTemplateColumns:
                    {
                      xs: "1fr",
                      sm: "1fr 1fr",
                    },

                  gap: 1.5,
                }}
              >
                <TicketField
                  label="Cliente"
                  value={
                    selectedTicket.client
                  }
                />

                <TicketField
                  label="Solicitante"
                  value={
                    selectedTicket.contact
                  }
                />

                <TicketField
                  label="Analista"
                  value={
                    selectedTicket.owner
                  }
                />

                <TicketField
                  label="Squad"
                  value={
                    selectedTicket.team
                  }
                />

                <TicketField
                  label="Categoria"
                  value={
                    selectedTicket.category
                  }
                />

                <TicketField
                  label="Causa"
                  value={
                    selectedTicket.cause
                  }
                />

                <TicketField
                  label="Serviço"
                  value={
                    selectedTicket.service
                  }
                />

                <TicketField
                  label="Departamento"
                  value={
                    selectedTicket.department
                  }
                />

                <TicketField
                  label="Status"
                  value={
                    selectedTicket.status
                  }
                />

                <TicketField
                  label="Urgência"
                  value={
                    selectedTicket.urgency
                  }
                />

                <TicketField
                  label="Abertura"
                  value={formatDateTime(
                    selectedTicket.createdDate
                  )}
                />

                <TicketField
                  label="Vencimento"
                  value={formatDateTime(
                    selectedTicket.dueDate
                  )}
                />

                <TicketField
                  label="Primeira resposta"
                  value={formatDateTime(
                    selectedTicket.firstResponseDate
                  )}
                />

                <TicketField
                  label="Venc. primeira resposta"
                  value={formatDateTime(
                    selectedTicket.firstResponseDueDate
                  )}
                />

                <TicketField
                  label="Tempo de vida"
                  value={formatMinutes(
                    selectedTicket.lifetimeMinutes
                  )}
                />

                <TicketField
                  label="Tempo parado"
                  value={formatMinutes(
                    selectedTicket.stoppedMinutes
                  )}
                />
              </Box>

              {selectedTicket.justification && (
                <>
                  <Divider
                    sx={{
                      my: 2,
                    }}
                  />

                  <Typography
                    variant="subtitle2"
        sx={{
          fontWeight: 800,
                      mb: 1,
                    }}
                  >
                    Justificativa
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{
                      whiteSpace:
                        "pre-wrap",
                    }}
                  >
                    {selectedTicket.justification}
                  </Typography>
                </>
              )}

              {(selectedTicket.taskNumber ||
                selectedTicket.taskStatus ||
                selectedTicket.deliveredVersion) && (
                <>
                  <Divider
                    sx={{
                      my: 2,
                    }}
                  />

                  <Typography
                    variant="subtitle2"
        sx={{
          fontWeight: 800,
                      mb: 1.5,
                    }}
                  >
                    Desenvolvimento
                  </Typography>

                  <Box
                    sx={{
                      display:
                        "grid",

                      gridTemplateColumns:
                        {
                          xs: "1fr",
                          sm: "1fr 1fr",
                        },

                      gap: 1.5,
                    }}
                  >
                    <TicketField
                      label="Task"
                      value={
                        selectedTicket.taskNumber
                          ? `#${selectedTicket.taskNumber}`
                          : null
                      }
                    />

                    <TicketField
                      label="Status da Task"
                      value={
                        selectedTicket.taskStatus
                      }
                    />

                    <TicketField
                      label="Versão entregue"
                      value={
                        selectedTicket.deliveredVersion
                      }
                    />
                  </Box>
                </>
              )}

              <Button
                fullWidth
                variant="outlined"
                sx={{
                  mt: 3,
                }}
                onClick={() =>
                  navigate(
                    "/tickets"
                  )
                }
              >
                Abrir tela de Tickets
              </Button>
            </>
          )}
        </Box>
      </Drawer>

      <Snackbar
        open={Boolean(copyMessage)}
        autoHideDuration={2200}
        onClose={() =>
          setCopyMessage("")
        }
        message={copyMessage}
      />
    </Box>
  );
}

/* =========================================================
   KPI
========================================================= */

/* =========================================================
   LEGENDA COMPACTA DOS GRÁFICOS
========================================================= */

function ClientPeriodNote({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return <Box sx={{ p: 1.75, mt: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
    <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: .75, mb: .5 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{title}</Typography>
      {action}
    </Stack>
    <Typography variant="body2" color="text.secondary">{children}</Typography>
  </Box>;
}

/* =========================================================
   NÚMEROS CLICÁVEIS
========================================================= */

function ClickableNumber({
  value,
  onClick,
  severity = "default",
}: {
  value: number;
  onClick: () => void;

  severity?:
    | "default"
    | "error"
    | "warning"
    | "success";
}) {
  const color =
    severity === "error"
      ? "error.main"
      : severity ===
        "warning"
      ? "warning.main"
      : severity ===
        "success"
      ? "success.main"
      : "primary.main";

  return (
    <TableCell align="right">
      <Button
        size="small"
        variant="text"
        onClick={onClick}
        sx={{
          minWidth: 30,
          p: 0.25,
          fontWeight: 800,
          color,
        }}
      >
        {value}
      </Button>
    </TableCell>
  );
}

/* =========================================================
   SITUAÇÃO DO CLIENTE
========================================================= */

function AttentionChip({
  level,
}: {
  level:
    AttentionLevel;
}) {
  if (
    level === "alto"
  ) {
    return (
      <Chip
        size="small"
        color="error"
        label="Alta atenção"
      />
    );
  }

  if (
    level ===
    "atencao"
  ) {
    return (
      <Chip
        size="small"
        color="warning"
        label="Atenção"
      />
    );
  }

  return (
    <Chip
      size="small"
      color="success"
      label="Normal"
      variant="outlined"
    />
  );
}

/* =========================================================
   CAMPO DO DETALHE
========================================================= */

function TicketField({
  label,
  value,
}: {
  label: string;

  value:
    | string
    | number
    | null
    | undefined;
}) {
  return (
    <Box>
      <Typography
        variant="caption"
        color="text.secondary"
      >
        {label}
      </Typography>

      <Typography
        variant="body2"
        sx={{
          fontWeight: 600,
          wordBreak:
            "break-word",
        }}
      >
        {value ?? "—"}
      </Typography>
    </Box>
  );
}

/* =========================================================
   TICKET ABERTO
========================================================= */

function formatSlaPercent(value: number | null) {
  return value === null ? "Sem medição" : `${value.toFixed(1)}%`;
}

function isOpen(
  ticket: Ticket
) {
  return isOperationallyOpen(ticket);
}

/* =========================================================
   NORMALIZAÇÃO
========================================================= */

function normalize(
  value:
    | string
    | null
    | undefined
) {
  if (!value) {
    return "";
  }

  return value
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .trim()
    .toLowerCase();
}

const clientName = (ticket: Ticket) => ticket.client?.trim() || "Sem cliente";
const ownerName = (ticket: Ticket) => ticket.owner?.trim() || "Sem responsável";
function statusName(ticket: Ticket) {
  const status = ticket.baseStatus;
  if (isResolvedTicket(ticket)) return "Resolvidos";
  if (status === "New") return "Novos";
  if (status === "InAttendance") return "Em atendimento";
  if (status === "Stopped") return "Parados";
  return "Outras situações";
}

function chartParts(rows: PieDataItem[]) {
  return rows.map((row, index) => ({ ...row, color: PIE_COLORS[index % PIE_COLORS.length]! }));
}

function isResolvedTicket(ticket: Ticket) {
  return ticket.baseStatus === "Resolved" || ticket.baseStatus === "Closed";
}

function resolutionRate(rows: Ticket[]) {
  return rows.length ? Math.round(rows.filter(isResolvedTicket).length / rows.length * 1000) / 10 : null;
}

const taskId = (ticket: Ticket) => ticket.azureWorkItem?.id ?? ticket.taskNumber;
const hasTask = (ticket: Ticket) => Boolean(taskId(ticket));
function taskSummary(rows: Ticket[]) {
  const tickets = rows.filter(hasTask);
  const byId = new Map<number, Ticket>();
  for (const ticket of tickets) {
    const id = taskId(ticket)!;
    if (!byId.has(id) || ticket.azureWorkItem) byId.set(id, ticket);
  }
  const representatives = [...byId.values()];
  const tasks = representatives.flatMap(ticket => ticket.azureWorkItem ? [ticket.azureWorkItem] : []);
  return { tickets, representatives, tasks };
}

function measuredResolutions(rows: Ticket[]) {
  const measured = rows.flatMap(ticket => {
    const minutes = ticketResolutionMinutes(ticket);
    return minutes === null ? [] : [{ ticket, minutes }];
  });
  return {
    tickets: measured.map(item => item.ticket),
    averageMinutes: measured.length ? Math.round(measured.reduce((sum, item) => sum + item.minutes, 0) / measured.length) : null,
  };
}

/* =========================================================
   TEMPO
========================================================= */

function ticketResolutionMinutes(ticket: Ticket): number | null {
  if (typeof ticket.lifetimeMinutes === "number" && ticket.lifetimeMinutes > 0) {
    return ticket.lifetimeMinutes;
  }

  // Encerramento administrativo pode ser posterior à solução; priorizar o marco resolvido.
  const endValue = ticket.resolvedDate || ticket.closedDate;
  if (!endValue) return null;

  const createdAt = new Date(ticket.createdDate).getTime();
  const endedAt = new Date(endValue).getTime();
  if (!Number.isFinite(createdAt) || !Number.isFinite(endedAt) || endedAt <= createdAt) return null;

  const elapsed = Math.round((endedAt - createdAt) / 60000);
  const stopped = Math.max(ticket.stoppedMinutes ?? 0, 0);
  return Math.max(elapsed - stopped, 1);
}

function isBug(ticket: Ticket) {
  // Categoria atual do Movidesk. Correção Azure e "Problema" não são automaticamente Bug.
  // Bug tecnicamente confirmado demanda evidência separada da análise de suporte.
  return normalize(ticket.category)==="bug";
}

function taskStatusGroup(ticket: Ticket) {
  const value = normalize(ticket.azureWorkItem?.state || ticket.taskStatus);
  if (!value) return "Sem status";
  if (["concluido", "closed", "done", "resolved"].some((item) => value.includes(item))) return "Concluída";
  if (["desenvolvimento", "development", "doing", "andamento"].some((item) => value.includes(item))) return "Em desenvolvimento";
  if (["analise", "analysis", "new", "novo", "qualificacao"].some((item) => value.includes(item))) return "Em análise";
  if (["cancelado", "canceled", "cancelled"].some((item) => value.includes(item))) return "Cancelada";
  return ticket.azureWorkItem?.state || ticket.taskStatus || "Outro";
}

function classifyExecutiveArea(ticket: Ticket) {
  const text = executiveClassificationText(ticket);
  const matches = (terms: string[]) => terms.some((term) => text.includes(term));

  if (matches(["insumo", "defensivo", "agrotoxico", "fertilizante", "receituario", "agriq", "sisdev", "indea"])) return "Insumos";
  if (matches(["legislacao", "legal", "tribut", "ibs", "cbs", "sped", "efd", "obrigacao fiscal"])) return "Legislação";
  if (matches(["vertical", "sementes", "beneficiamento de sementes", "armazenagem", "armazem"])) return "Verticais";
  if (matches(["financeiro", "titulo", "boleto", "bordero", "bancario", "contas a pagar", "contas a receber", "acerto", "pedido de compra", "cotacao", "solicitacao de compra", "ordem de compra", "compras", "faturamento de entrada", "importacao nf", "importador de nota", "nota de entrada", "nfe de terceiro", "contrato", "fixacao", "graos", "ato cooperado", "saldo agricola", "estoque", "romaneio", "pesagem", "lote", "classificacao"])) return "Backoffice";
  return "Outras frentes";
}

function classifyExecutiveProcess(ticket: Ticket) {
  const area = classifyExecutiveArea(ticket);
  const text = executiveClassificationText(ticket);
  const matches = (terms: string[]) => terms.some((term) => text.includes(term));

  if (matches(["pedido de venda", "orcamento", "tabela de preco", "comissao", "vendedor", "faturamento de saida", "venda"])) return "Vendas e Faturamento";
  if (matches(["cadastro de pessoa", "cadastro pessoa", "cliente", "fornecedor", "produto", "item", "filial", "usuario", "parametro", "configurador"])) return "Cadastros e Configurações";
  if (matches(["relatorio", "painel", "dashboard", "analytics", "consulta", "impressao", "layout"])) return "Relatórios e Consultas";
  if (matches(["integracao", "api", "webservice", "sincron", "importacao", "exportacao", "xml", "arquivo", "conector"])) return "Integrações e Importações";
  if (matches(["permissao", "acesso", "perfil", "senha", "login", "seguranca", "autorizacao"])) return "Acessos e Segurança";
  if (matches(["lentidao", "performance", "desempenho", "timeout", "servidor", "processamento", "erro 500"])) return "Desempenho e Infraestrutura";
  if (area === "Insumos") return "Insumos e Receituário";
  if (area === "Legislação") return "Legislação e Obrigações";
  if (area === "Verticais" && matches(["semente", "beneficiamento"])) return "Vertical - Sementes";
  if (area === "Verticais" && matches(["armazenagem", "armazem", "silo"])) return "Vertical - Armazém";
  if (matches(["romaneio", "pesagem", "classificacao", "balanca"])) return "Recebimento e Romaneios";
  if (matches(["financeiro", "titulo", "boleto", "bordero", "bancario", "contas a pagar", "contas a receber", "acerto", "caixa", "despesa"])) return "Financeiro";
  if (matches(["pedido de compra", "cotacao", "solicitacao de compra", "ordem de compra", "compras"])) return "Compras";
  if (matches(["faturamento de entrada", "importacao nf", "importador de nota", "nota de entrada", "nfe de terceiro"])) return "Faturamento de Entrada";
  if (matches(["contrato", "fixacao", "graos", "ato cooperado", "saldo agricola", "barter"])) return "Contratos e Grãos";
  if (matches(["estoque", "lote", "saldo", "inventario", "movimentacao"])) return "Estoque";
  if (matches(["fiscal", "nf-e", "nfe", "mdf-e", "mdfe", "ct-e", "cte", "sefaz", "tribut", "sped", "efd"])) return "Fiscal e Documentos Eletrônicos";
  if (matches(["contabil", "contabilidade", "plano de contas", "lancamento contabil", "centro de custo"])) return "Contábil";
  if (matches(["producao", "ordem de producao", "industrial", "formula", "beneficiamento"])) return "Produção";
  if (ticket.service?.trim()) return `Serviço: ${ticket.service.trim()}`;
  if (ticket.category?.trim()) return `Categoria: ${ticket.category.trim()}`;
  if (ticket.department?.trim()) return `Área: ${ticket.department.trim()}`;
  return "Processo não informado";
}

function executiveClassificationText(ticket: Ticket) {
  return normalize([
    ticket.subject,
    ticket.category,
    ticket.service,
    ticket.department,
    (ticket.ownerTeam ?? ticket.team),
    ticket.cause,
  ].filter(Boolean).join(" "));
}

function groupChartData(
  tickets: Ticket[],
  getName: (ticket: Ticket) => string,
  limit: number,
): PieDataItem[] {
  const counts = new Map<string, number>();
  tickets.forEach((ticket) => {
    const name = getName(ticket);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  });
  const ordered = Array.from(counts, ([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
  const visible = ordered.slice(0, limit);
  const others = ordered.slice(limit).reduce((sum, item) => sum + item.value, 0);
  if (others) visible.push({ name: "Outros", value: others });
  return visible;
}

function clientInitials(client: string) {
  const ignored = new Set(["de", "da", "do", "das", "dos", "e"]);
  const words = client.split(/\s+/).filter((word) => word && !ignored.has(normalize(word)));
  return words.slice(0, 3).map((word) => word[0]).join("").toUpperCase();
}

function formatMinutes(
  minutes:
    | number
    | null
) {
  if (
    minutes === null ||
    minutes ===
      undefined
  ) {
    return "—";
  }

  if (
    minutes < 60
  ) {
    return `${minutes} min`;
  }

  const hours =
    Math.floor(
      minutes / 60
    );

  const remainingMinutes =
    minutes % 60;

  if (
    hours < 24
  ) {
    return `${hours}h ${remainingMinutes}min`;
  }

  const days =
    Math.floor(
      hours / 24
    );

  const remainingHours =
    hours % 24;

  return `${days}d ${remainingHours}h`;
}

/* =========================================================
   DATA
========================================================= */

function formatDateTime(
  date:
    | string
    | null
) {
  if (!date) {
    return "—";
  }

  const parsed =
    new Date(date);

  if (
    Number.isNaN(
      parsed.getTime()
    )
  ) {
    return "—";
  }

  return new Intl.DateTimeFormat(
    "pt-BR",
    {
      dateStyle:
        "short",

      timeStyle:
        "short",
    }
  ).format(parsed);
}

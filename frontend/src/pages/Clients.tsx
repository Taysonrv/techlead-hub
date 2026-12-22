import { separateProtocol } from "../utils/drilldownRows";
import { useAnalysisPortfolio } from "../components/AnalysisPortfolio";
import { api, getApiErrorMessage } from "../services/api";
import { subscribeTicketSnapshotRefresh } from "../services/ticketSnapshot";
import { DetailDrawer } from "../components/DetailDrawer";
import { TicketDrilldownExplorer, type TicketDrilldownFilters } from "../components/TicketDrilldownExplorer";
import { ClientDeliveryInsights } from "../components/ClientDeliveryInsights";
import { ClientMeetingInsights } from "../components/ClientMeetingInsights";
import { SelectableDonut, SelectableHorizontalBars, SelectableLines } from "../components/ExecutiveChartControls";
import { clientAnalyticsByRange, clientMovementTimeline } from "../utils/clientMeetingAnalytics";
import { clientDateBounds } from "../utils/clientPeriods";
import { formatCoordinationRange } from "../utils/coordinationPeriod";
import { useClientPeriods } from "../hooks/useClientPeriods";
import { KpiGrid } from "../components/KpiGrid";
import { useAuth } from "../context/AuthContext";
import { useSearchParams } from "react-router-dom";
import { remember, variation } from "../utils/workspaceTools";
import { useEffect, useMemo, useState } from "react";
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
  Autocomplete,
  Collapse,
  TextField,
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
  AccessTimeOutlined,
  PictureAsPdfOutlined,
  ExpandMoreOutlined,
} from "@mui/icons-material";

import { useNavigate } from "react-router-dom";

import { useTicketSnapshot } from "../hooks/useTicketSnapshot";
import { calculateTimestampSla } from "../utils/timestampSla";
import { isOperationallyOpen } from "../utils/operationalMetrics";
import "./ClientsHeader.css";
import { ContentState } from "../components/ContentState";
import { AsyncState } from "../components/AsyncState";
import { StatusPill } from "../components/StatusPill";
import { ExportTicketsButton } from "../components/ExportTicketsButton";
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

type ClientSource = ReturnType<typeof useAnalysisPortfolio>;
type ClientSnapshot = Pick<ReturnType<typeof useTicketSnapshot<Ticket>>, "data"|"loading"|"error"|"updatedAt"|"refresh">;
export function Clients() {
  const source = useAnalysisPortfolio();
  return source.scoped ? <ProjectClients key={source.key} source={source}/> : <ProductionClients key={source.key} source={source}/>;
}

function ProductionClients({source}:{source:ClientSource}) {
  const snapshot=useTicketSnapshot<Ticket>();
  return <ClientView source={source} snapshot={snapshot}/>;
}

function ProjectClients({source}:{source:ClientSource}) {
  const [revision,reload]=useState(0);
  const [state,setState]=useState<Omit<ClientSnapshot,"refresh">&{clients:string[]}>({
    data:null,loading:true,error:null,updatedAt:null,clients:[],
  });
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    setState(prev=>({...prev,loading:true,error:null}));
    void api.get<{clients:string[];tickets:Ticket[];surveysAvailable:boolean}>(source.endpoint+"/clients",{signal,timeout:60000})
      .then(({data})=>{
        if(signal.aborted)return;
        if(!Array.isArray(data.clients)||!Array.isArray(data.tickets)) throw new Error("Resposta de carteira inválida.");
        setState({clients:data.clients,data:data.tickets,loading:false,
          error:data.surveysAvailable===false?"Pesquisas de satisfação indisponíveis nesta instalação. Os demais indicadores estão disponíveis.":null,
          updatedAt:new Date()});
      }).catch(error=>{
        if(!signal.aborted)setState({clients:[],data:null,loading:false,updatedAt:null,
          error:getApiErrorMessage(error,"Não foi possível consultar a carteira.")});
      });
    return ()=>controller.abort();
  },[source.endpoint,revision]);
  useEffect(()=>subscribeTicketSnapshotRefresh(()=>reload(n=>n+1)),[]);
  return <ClientView source={source} projects={state.clients} snapshot={{...state,refresh:()=>reload(n=>n+1)}}/>;
}

function ClientView({source,snapshot,projects}:{source:ClientSource;snapshot:ClientSnapshot;projects?:string[]}) {
  const { user } = useAuth();
  const [queryParams] = useSearchParams();
  const requestedClient=queryParams.get("cliente")??"";
  const initialClient=projects && !projects.includes(requestedClient) ? "" : requestedClient;
  const [clientsPage, setClientsPage] = useState(0);
  const navigate = useNavigate();
  const [exportingPresentation, setExportingPresentation] = useState(false);

  const { data, loading, error, updatedAt, refresh } = snapshot;
  const tickets = useMemo(() => data ?? [], [data]);
  const [printError, setPrintError] = useState<string | null>(null);

  /* Filtros locais */

  const [
    selectedClient,
    setSelectedClient,
  ] = useState(initialClient);
  useEffect(() => { setSelectedClient(initialClient); }, [initialClient]);
  useEffect(() => {
    if (selectedClient && tickets.some(t => t.client === selectedClient && t.isWithSimer))
      remember(user?.id, selectedClient, "/clientes?carteira=" + (source.phase==="implementation"?"implantacao":"producao") + "&cliente=" + encodeURIComponent(selectedClient));
  }, [selectedClient, user?.id, tickets,source.phase]);

  const [
    category,
    setCategory,
  ] = useState("");

  const [status, setStatus] = useState("");
  const [owner, setOwner] = useState("");
  const [executiveArea, setExecutiveArea] = useState("");
  const [businessArea, setBusinessArea] = useState("");
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const activeFilterCount = [category, status, owner, businessArea, executiveArea].filter(Boolean).length;

  /* Drill-down */

  const [
    drilldown,
    setDrilldown,
  ] = useState<DrilldownState>(null);

  const [drilldownFilters, setDrilldownFilters] = useState<TicketDrilldownFilters>({ query: "", status: "all" });

  const [
    selectedTicket,
    setSelectedTicket,
  ] = useState<Ticket | null>(null);

  const [
    copyMessage,
    setCopyMessage,
  ] = useState("");

  const periods = useClientPeriods();

  async function exportClientPresentation() {
    if (exportingPresentation) return;
    setExportingPresentation(true);
    setPrintError(null);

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
        setPrintError("Não foi possível abrir a impressão desta tela.");
      }
    }, 650);
  }


  /* =======================================================
     CLIENTES DISPONÍVEIS
  ======================================================= */

  const clientOptions = useMemo(() => {
    if (projects) return projects;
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
  }, [tickets,projects]);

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
  const repeated = useMemo(() => {
    const groups = new Map<string, Ticket[]>();
    for (const ticket of scopedTickets) {
      const title = normalize(ticket.subject).replace(/\s+/g, " ").trim();
      if (!title || !ticket.client) continue;
      const key = JSON.stringify([ticket.client, title]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ticket);
    }
    return [...groups.values()].filter(g => g.length > 1).sort((a, b) => b.length - a.length);
  }, [scopedTickets]);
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
    setDrilldownFilters({ query: "", status: "all" });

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

  if (data === null) {
    return (
      <AsyncState
        status={loading ? "loading" : "error"}
        data={tickets}
        error={error}
        onRetry={refresh}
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

      {error && <Alert severity="warning" sx={{ mb: 2 }} action={<Button onClick={refresh} disabled={loading}>Tentar novamente</Button>}>{error}</Alert>}
      {printError && <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setPrintError(null)}>{printError}</Alert>}
      <Box component="header" className="clients-header" aria-labelledby="clients-title">
        <Box className="clients-header-summary">
          <Stack direction="row" sx={{ minWidth: 0, alignItems: "center", gap: 1.5 }}>
            {selectedClient && (
              <Avatar variant="rounded" aria-hidden="true" sx={{ width: 44, height: 44, bgcolor: aliareColors.greenDark, color: "white", fontSize: ".9rem", fontWeight: 800 }}>
                {clientInitials(selectedClient)}
              </Avatar>
            )}
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
                <Typography component="h1" id="clients-title" sx={{
                  fontSize: { xs: "1.4rem", sm: "1.75rem" }, fontWeight: 800, lineHeight: 1.15,
                  letterSpacing: "-.025em", overflowWrap: "anywhere",
                }}>
                  {selectedClient || "Clientes"}
                </Typography>
                <Box component="span" className="clients-portfolio">{source.label}</Box>
              </Stack>
              <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 1.75, rowGap: .5, mt: .75, color: "text.secondary" }}>
                <Typography variant="caption">
                  {scopedTickets.length.toLocaleString("pt-BR")} {scopedTickets.length === 1 ? "abertura" : "aberturas"} no período
                  <Box component="span" sx={{ display: "none", displayPrint: "inline" }}> · {formatCoordinationRange(periods.general)}</Box>
                </Typography>
                {updatedAt && (
                  <Typography component="time" dateTime={updatedAt.toISOString()} variant="caption" sx={{ display: "inline-flex", alignItems: "center", gap: .5 }}>
                    <AccessTimeOutlined sx={{ fontSize: 14 }} />
                    Consulta em {updatedAt.toLocaleDateString("pt-BR")} às {updatedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                  </Typography>
                )}
              </Stack>
            </Box>
          </Stack>

          <Box className="clients-header-actions client-print-hidden">
            {source.switchable ? source.picker : !source.dedicated && <Button className="client-print-hidden" variant="outlined" onClick={() => navigate("/tickets?carteira=implantacao")}>
              Consultar implantação
            </Button>}
            <Button className="client-print-hidden" variant="contained" startIcon={<PictureAsPdfOutlined />}
              disabled={exportingPresentation || tickets.length === 0} onClick={() => void exportClientPresentation()}>
              {exportingPresentation ? "Gerando PDF..." : "Exportar PDF"}
            </Button>
          </Box>
        </Box>

        <Box className="clients-header-filters client-print-hidden">
          <Box className="clients-header-toolbar">
            <Autocomplete
              id="clients-client-selector"
              fullWidth size="small" options={clientOptions}
              value={selectedClient || null}
              onChange={(_, value) => setSelectedClient(value ?? "")}
              noOptionsText="Nenhum cliente da carteira encontrado"
              clearText="Limpar cliente"
              openText="Mostrar clientes"
              closeText="Fechar clientes"
              slotProps={{ paper: { sx: { maxWidth: "min(94vw,640px)", "& .MuiAutocomplete-option": { whiteSpace: "normal", overflowWrap: "anywhere" } } } }}
              renderInput={params => <TextField {...params} label={source.phase==="implementation"?"Cliente em implantação":"Cliente em produção"} placeholder="Pesquise ou selecione um cliente" />}
            />
            {periods.generalControl}
            <Box className="clients-filter-actions">
              <Button size="small" variant={advancedFiltersOpen ? "contained" : "outlined"}
                onClick={() => setAdvancedFiltersOpen(value => !value)}
                endIcon={<ExpandMoreOutlined sx={{ transform: advancedFiltersOpen ? "rotate(180deg)" : "none", transition: "transform .2s" }} />}
                aria-expanded={advancedFiltersOpen} aria-controls="clients-advanced-filters">
                {advancedFiltersOpen ? "Ocultar filtros" : "Mais filtros"}
                {activeFilterCount > 0 && ` (${activeFilterCount})`}
              </Button>
              {(selectedClient || activeFilterCount > 0) && (
                <Button variant="text" onClick={clearFilters} aria-label="Limpar filtros da carteira">Limpar filtros</Button>
              )}
            </Box>
          </Box>
          {!advancedFiltersOpen && activeFilterCount > 0 &&
            <Stack direction="row" sx={{gap:.5,flexWrap:"wrap",mt:1}}>
              {[
                ["Categoria",category,()=>setCategory("")],
                ["Status",status,()=>setStatus("")],
                ["Responsável",owner,()=>setOwner("")],
                ["Área",businessArea,()=>setBusinessArea("")],
                ["Frente",executiveArea,()=>setExecutiveArea("")],
              ].filter(([,value])=>Boolean(value)).map(([label,value,reset])=>
                <Chip key={String(label)} size="small" variant="outlined" label={String(label)+": "+String(value)}
                  onDelete={reset as ()=>void} sx={{maxWidth:"min(320px, 100%)"}}/>)}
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
        </Box>
      </Box>

      <Box sx={{ mb: 1.5, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Demanda e recorrência · período geral</Typography>
        <Typography variant="body2">{scopedTickets.length} aberturas · {generalAnalysis.opened.previous} no período anterior equivalente · {variation(scopedTickets.length, generalAnalysis.opened.previous)}</Typography>
        <Typography variant="caption" color="text.secondary">{repeated.length ? "Assuntos repetidos no mesmo cliente. Selecione para conferir os atendimentos." : "Sem assuntos repetidos no mesmo cliente neste recorte."}</Typography>
        {repeated.slice(0, 5).map(group => <Box key={group[0].movideskId}><Button size="small" sx={{ textAlign: "left" }}
          onClick={() => showTickets("Assunto recorrente", group, group[0].client ?? "")}>{group.length}× · {group[0].client} · {group[0].subject}</Button></Box>)}
      </Box>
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
      <DetailDrawer
        open={Boolean(drilldown) && !selectedTicket}
        onClose={() => setDrilldown(null)}
        eyebrow="Análise de carteira · Clientes"
        title={drilldown?.title ?? "Atendimentos"}
        subtitle={drilldown?.subtitle}
        actions={drilldown && <>
          <Chip size="small" variant="outlined" label={drilldown.tickets.filter(ticket => /bug/i.test(ticket.category ?? "")).length + " bug(s)"} />
          <Chip size="small" variant="outlined" label={drilldown.tickets.filter(ticket => ticket.taskNumber || ticket.azureWorkItem).length + " com Task"} />
        </>}
        footer={<Button size="small" fullWidth variant="outlined" onClick={() => navigate(source.scoped?"/implantacao?"+new URLSearchParams({fase:source.phase,cliente:selectedClient}):"/tickets")}>{source.scoped?"Abrir Central de Implantação":"Abrir central de Tickets"}</Button>}
      >
        {drilldown && <TicketDrilldownExplorer tickets={drilldown.tickets} onSelect={setSelectedTicket} onOpen={openMovideskTicket}
          onCopy={copyTicketNumber} filters={{ value: drilldownFilters, onChange: setDrilldownFilters }}
          emptyLabel="Nenhum atendimento encontrado para os filtros selecionados."
          actions={filtered => <ExportTicketsButton tickets={filtered} title={drilldown.title} subtitle={drilldown.subtitle ?? "Análise por cliente"} />}
          extra={ticket => <Stack direction="row" useFlexGap spacing={.75} sx={{ flexWrap: "wrap", alignItems: "center", mt: .85 }}>
            <Typography variant="caption" color="text.secondary">Abertura em {formatDateTime(ticket.createdDate)}</Typography>
            {(ticket.taskNumber || ticket.azureWorkItem) && <Chip size="small" color="info" variant="outlined" label="Com Task" />}
          </Stack>} />}
      </DetailDrawer>

      {/* =================================================
          DRAWER - DETALHE DO TICKET
      ================================================= */}

      <DetailDrawer
        open={Boolean(
          selectedTicket
        )}
        onClose={() =>
          setSelectedTicket(
            null
          )
        }
        title={selectedTicket ? "Ticket #" + selectedTicket.movideskId : "Atendimento"}
        subtitle={separateProtocol(selectedTicket)}
      >
        <Box sx={{ minWidth: 0 }}>
          {selectedTicket && (
            <>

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
                  navigate(source.scoped?"/implantacao?"+new URLSearchParams({
                    ticket:String(selectedTicket.movideskId),cliente:selectedTicket.client??"",fase:source.phase,
                  }):"/tickets")
                }
              >
                {source.scoped?"Abrir na Central de Implantação":"Abrir tela de Tickets"}
              </Button>
            </>
          )}
        </Box>
      </DetailDrawer>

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

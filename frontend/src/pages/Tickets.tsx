import { TicketColumns } from "../components/TicketColumns";
import { deadlineLabel, solutionDeadline, inQueue, queueNames, readLocal, remember, variation, writeLocal, type Queue } from "../utils/workspaceTools";
import { useLocation } from "react-router-dom";
import { useLayoutEffect } from "react";
import type { PeriodOption } from "../context/FiltersContext";
import { SUPPORT_ANALYSTS } from "../config/supportAnalysts";
import { portfolioLabels, portfolioFromUrl, portfolioUrlValue, portfolioPath, type Portfolio } from "../utils/portfolio";
import { DetailDrawer } from "../components/DetailDrawer";
import { KpiGrid } from "../components/KpiGrid";
import { useId } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Menu,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";

import {
  ContentCopyOutlined,
  ExpandLessOutlined,
  ExpandMoreOutlined,
  OpenInNewOutlined,
  SearchOutlined,
  TuneOutlined,
  AccountTreeOutlined,
  ShareOutlined,
  MoreHorizOutlined,
} from "@mui/icons-material";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { api } from "../services/api";
import { isOperationallyOpen } from "../utils/operationalMetrics";
import { getTicketSnapshot, getTicketSnapshotState, subscribeTicketSnapshotRefresh } from "../services/ticketSnapshot";
import { useFilters } from "../context/FiltersContext";
import { PeriodFilter } from "../components/PeriodFilter";
import { PageHeader } from "../components/PageHeader";
import { ContentState } from "../components/ContentState";
import { AsyncState } from "../components/AsyncState";
import { KpiCard as ExecutiveKpiCard } from "../components/KpiCard";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

import {
  aliareColors,
} from "../theme/theme";

import {
  semanticChartColors,
} from "../theme/chartPalette";

import {
  calculateServiceLevel,
  formatServiceMinutes,
  type DeadlineLevel,
  type ServiceLevelResult,
} from "../utils/serviceLevel";

/* =========================================================
   TIPOS
========================================================= */


function isSupportAnalystName(value: string | null | undefined) {
  const normalized = normalize(value).trim();
  return SUPPORT_ANALYSTS.some((analyst) => normalize(analyst).trim() === normalized);
}

type Ticket = {
  id: number;
  movideskId: number;

  protocol: string | null;
  subject: string;

  client: string | null;
  contact: string | null;

  owner: string | null;
  ownerTeam?: string | null;
  team?: string | null;
  isWithSimer?: boolean;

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
  serviceFirstLevel: string | null;
  serviceSecondLevel: string | null;
  serviceThirdLevel: string | null;
  businessArea: string | null;

  createdDate: string;
  dueDate: string | null;
  slaSolutionDueDate?: string | null;
  slaPaused?: boolean | null;

  firstResponseDueDate: string | null;
  firstResponseDate: string | null;

  resolvedDate: string | null;
  closedDate: string | null;
  canceledDate: string | null;
  reopenedDate: string | null;
  lastActionDate: string | null;
  lastUpdate: string | null;
  actionCount: number | null;
  resolvedInFirstCall: boolean | null;
  ownerHandoffs?: number;
  reopenCount?: number;
  satisfactionScore?: number | null;
  satisfactionComment?: string | null;
  satisfactionDate?: string | null;
  satisfactionSource?: string | null;
  timeAppointmentSummary?: { count: number; accountedHours: number };
  historySummary?: { ownerChanges: number; statusChanges: number; ownerWorkingHours: number; statusWorkingHours: number };
  timeline?: Array<{ date: string; type: string; title: string; description: string | null; author: string | null }>;

  lifetimeMinutes: number | null;
  stoppedMinutes: number | null;
  stoppedWorkingMinutes?: number | null;

  taskNumber: number | null;
  taskStatus: string | null;
  taskTitle: string | null;
  taskType: string | null;
  taskUrl: string | null;
  registeredVersion: string | null;
  deliveredVersion: string | null;

  azureWorkItem?: AzureTaskSummary | null;

  importSource?: string | null;
  importedAt?: string | null;
  importBatch?: string | null;
};

type TicketAnalytics = {
  timeline: NonNullable<Ticket["timeline"]>;
  ownerHandoffs: number;
  reopenCount: number;
  satisfactionScore: number | null;
  satisfactionComment: string | null;
  satisfactionDate: string | null;
  satisfactionSource: string | null;
  timeAppointmentSummary?: { count: number; accountedHours: number };
  historySummary?: { ownerChanges: number; statusChanges: number; ownerWorkingHours: number; statusWorkingHours: number };
};

type AzureTaskSummary = {
  id: number;
  workItemType: string;
  title: string;
  state: string;
  assignedToName: string | null;
  client: string | null;
  criticality: string | null;
  module: string | null;
  process: string | null;
  movideskTicket: number | null;
  deliveredVersion: string | null;
  prioritized: boolean | null;
  blockedProcess: boolean | null;
  azureChangedAt: string | null;
  stateChangedAt?: string | null;
  syncedAt?: string | null;
};

type AzureTaskDetail =
  AzureTaskSummary & {
    azureWebUrl?: string | null;
  };

type AttentionLevel =
  | "normal"
  | "attention"
  | "high"
  | "critical"
  | "excluded";

type SortMode =
  | "priority"
  | "newest"
  | "oldest"
  | "urgency"
  | "stopped"
  | "deadline";

type QuickFilter =
  | "all"
  | "open"
  | "stopped"
  | "attention"
  | "unassigned"
  | null;

type FilterSelectProps = { label: string; value: string[]; options: string[]; onChange: (value: string[]) => void; };

type KpiCardProps = {
  title: string;
  value: number;
  description: string;
  info?: string;
  accent?: string;
  active?: boolean;
  onClick: () => void;
};

/* =========================================================
   COMPONENTE
========================================================= */

type TicketView = {
  status: string[]; urgency: string[]; category: string[]; team: string[]; service: string[]; businessArea: string[]; serviceLevel1: string[]; serviceLevel3: string[]; origin: string[]; owner: string[]; client: string[];
  search: string; sortMode: SortMode; quickFilter: QuickFilter; showMoreFilters: boolean;
  favoritesOnly: boolean; period: PeriodOption; startDate: string; endDate: string;
};
type TicketSession = TicketView & { page: number; rowsPerPage: number; top: number; left: number; tableTop: number };

export function Tickets() {
  const [params] = useSearchParams();
  const portfolio = portfolioFromUrl(params.get("carteira"));
  return <PortfolioTickets key={portfolio + params.get("fila")} portfolio={portfolio} />;
}

function PortfolioTickets({ portfolio }: { portfolio: Portfolio }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const defaultAnalystApplied = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const rawQueue = searchParams.get("fila");
  const queue = rawQueue && Object.hasOwn(queueNames, rawQueue) ? rawQueue as Queue : null;
  const [reference] = useState<number>(() => location.state?.reference ?? Date.now());
  const scope = `hub:tickets:${user?.id}:${portfolio}`;
  const [initial] = useState(() => queue ? null : readLocal<TicketSession | null>(scope, null, true));
  const [favorites, setFavorites] = useState(() => readLocal<number[]>(scope + ":stars", []));
  const [favoritesOnly, setFavoritesOnly] = useState(initial?.favoritesOnly ?? false);
  const [savedViews, setSavedViews] = useState(() => readLocal<{name: string; values: TicketView}[]>(scope + ":views", []));
  const [viewName, setViewName] = useState("");
  const [clock, setClock] = useState(Date.now);
  const table = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [ticketActionsAnchor, setTicketActionsAnchor] = useState<HTMLElement | null>(null);

  const [
    tickets,
    setTickets,
  ] =
    useState<Ticket[]>([]);

  const [
    loading,
    setLoading,
  ] =
    useState(true);

  const [
    error,
    setError,
  ] =
    useState<
      string | null
    >(null);

  const [
    selectedTicket,
    setSelectedTicket,
  ] =
    useState<
      Ticket | null
    >(null);

  const [
    azureTask,
    setAzureTask,
  ] = useState<AzureTaskDetail | null>(null);

  const [
    azureTaskLoading,
    setAzureTaskLoading,
  ] = useState(false);

  const [
    azureTaskError,
    setAzureTaskError,
  ] = useState<string | null>(null);

  const [
    search,
    setSearch,
  ] =
    useState(initial?.search ?? "");

  const [status, setStatus] = useState<string[]>(initial?.status ?? []);

  const [urgency, setUrgency] = useState<string[]>(initial?.urgency ?? []);

  const [category, setCategory] = useState<string[]>(initial?.category ?? []);




  const [team, setTeam] = useState<string[]>(initial?.team ?? []);

  const [service, setService] = useState<string[]>(initial?.service ?? []);

  const [businessArea, setBusinessArea] = useState<string[]>(initial?.businessArea ?? []);
  const [serviceLevel1, setServiceLevel1] = useState<string[]>(initial?.serviceLevel1 ?? []);
  const [serviceLevel3, setServiceLevel3] = useState<string[]>(initial?.serviceLevel3 ?? []);
  const [origin, setOrigin] = useState<string[]>(initial?.origin ?? []);

  const [
    showMoreFilters,
    setShowMoreFilters,
  ] =
    useState(initial?.showMoreFilters ?? false);

  const [
    sortMode,
    setSortMode,
  ] =
    useState<SortMode>(
      initial?.sortMode ?? "priority"
    );

  const [
    quickFilter,
    setQuickFilter,
  ] =
    useState<QuickFilter>(
      initial?.quickFilter ?? null
    );

  const [
    copyMessage,
    setCopyMessage,
  ] =
    useState("");

  const [page, setPage] = useState(initial?.page ?? 0);
  const [rowsPerPage, setRowsPerPage] = useState(initial?.rowsPerPage ?? 25);

  const {
    effectiveStartDate,
    effectiveEndDate,
    clients: globalClients, setClients: setGlobalClients,
    period, setPeriod, startDate, endDate, setStartDate, setEndDate,
    analysts: sharedAnalysts,
    setAnalysts: setSharedAnalysts,
  } = useFilters();
  const [queueOwners, setQueueOwners] = useState<string[]>([]);
  const [queueClients, setQueueClients] = useState<string[]>([]);
  const owner = queue ? queueOwners : sharedAnalysts;
  const setOwner = queue ? setQueueOwners : setSharedAnalysts;
  const client = queue ? queueClients : globalClients;
  const setClient = queue ? setQueueClients : setGlobalClients;
  const view = { status, urgency, category, team, service, businessArea, serviceLevel1, serviceLevel3, origin, search, sortMode, quickFilter, showMoreFilters, favoritesOnly, owner, client, period, startDate, endDate };
  function applyView(v: TicketView) {
    setStatus(v.status);
    setUrgency(v.urgency);
    setCategory(v.category);
    setTeam(v.team);
    setService(v.service);
    setBusinessArea(v.businessArea);
    setServiceLevel1(v.serviceLevel1);
    setServiceLevel3(v.serviceLevel3);
    setOrigin(v.origin);
    setSearch(v.search);
    setSortMode(v.sortMode);
    setQuickFilter(v.quickFilter);
    setShowMoreFilters(v.showMoreFilters);
    setFavoritesOnly(v.favoritesOnly);
    setOwner(v.owner);
    setClient(v.client);
    setPeriod(v.period);
    setStartDate(v.startDate);
    setEndDate(v.endDate);
    setPage(0);
  }
  function updateViews(next: typeof savedViews) {
    if (writeLocal(scope + ":views", next)) { setSavedViews(next); setViewName(""); }
    else setCopyMessage("Não foi possível salvar esta visão neste dispositivo.");
  }
  function ticketPath(id: number) { return portfolioPath("/operacao/tickets?movidesk=" + id, portfolio); }
  const selectedId = selectedTicket?.movideskId;
  useEffect(() => {
    if (selectedId) remember(user?.id, "Ticket #" + selectedId, portfolioPath("/operacao/tickets?movidesk=" + selectedId, portfolio));
  }, [selectedId, portfolio, user?.id]);
  async function copyText(text: string) {
    try { await navigator.clipboard.writeText(text); setCopyMessage("Copiado."); }
    catch { setCopyMessage("Não foi possível copiar."); }
  }
  const previousCount = useMemo(() => {
    const start = startOfDay(effectiveStartDate);
    const previous = new Date(start);
    previous.setDate(start.getDate() - Math.round((+endOfDay(effectiveEndDate) + 1 - +start) / 86400000));
    return tickets.filter(t => t.isWithSimer && new Date(t.createdDate) >= previous && new Date(t.createdDate) < start).length;
  }, [tickets, effectiveStartDate, effectiveEndDate]);


  /* =======================================================
     CARREGAMENTO
  ======================================================= */

  useEffect(() => {
    const controller = new AbortController();
    let refreshing = false;
    async function loadTickets(initial = false) {
      if (refreshing) return;
      refreshing = true;
      try {
        if (initial) setLoading(true);
        const snapshot = await getTicketSnapshot<Ticket>(portfolio);
        if (!controller.signal.aborted) { setTickets(snapshot); setError(getTicketSnapshotState(portfolio).lastErrorAt ? "A atualização falhou. Exibindo os últimos dados disponíveis." : null); }
      } catch {
        if (!controller.signal.aborted) setError("Não foi possível atualizar os tickets. Os últimos dados disponíveis foram preservados.");
      } finally {
        refreshing = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadTickets(true);
    const unsubscribe = subscribeTicketSnapshotRefresh(() => { void loadTickets(); });
    return () => { unsubscribe(); controller.abort(); };
  }, [portfolio]);

  /* =======================================================
     NAVEGAÇÃO CRUZADA / AZURE
  ======================================================= */

  useEffect(() => {
    if (tickets.length === 0) return;

    const movideskParam = Number(searchParams.get("movidesk"));
    const taskParam = Number(searchParams.get("task"));

    const linkedTicket = tickets.find((ticket) =>
      (Number.isInteger(movideskParam) && movideskParam > 0 && ticket.movideskId === movideskParam) ||
      (Number.isInteger(taskParam) && taskParam > 0 && ticket.taskNumber === taskParam)
    );

    if (linkedTicket) {
      setSelectedTicket(linkedTicket);
      const next = new URLSearchParams(searchParams);
      next.delete("movidesk");
      next.delete("task");
      setSearchParams(next, { replace: true });
    }
  }, [tickets, searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;

    async function loadAzureTask() {
      if (!selectedTicket?.taskNumber) {
        setAzureTask(null);
        setAzureTaskError(null);
        return;
      }

      try {
        setAzureTaskLoading(true);
        setAzureTaskError(null);

        const response = await api.get<AzureTaskDetail>(
          `/azure-work-items/${selectedTicket.taskNumber}`, { params: { portfolio } }
        );

        if (active) setAzureTask(response.data);
      } catch (requestError) {
        console.error("Erro ao carregar Task do Azure:", requestError);
        if (active) {
          setAzureTask(null);
          setAzureTaskError("A Task vinculada não foi localizada na base sincronizada do Azure DevOps.");
        }
      } finally {
        if (active) setAzureTaskLoading(false);
      }
    }

    void loadAzureTask();
    return () => { active = false; };
  }, [selectedTicket?.taskNumber, portfolio]);

  useEffect(() => {
    let active = true;
    const ticketId = selectedTicket?.id;

    if (!ticketId || selectedTicket.timeline) return () => { active = false; };

    async function loadTicketAnalytics() {
      try {
        const response = await api.get<TicketAnalytics>(
          `/dashboard/tickets/${ticketId}/analytics`, { params: { portfolio } }
        );

        if (!active) return;
        setSelectedTicket((current) => {
          if (!current || current.id !== ticketId) return current;
          return { ...current, ...response.data };
        });
      } catch (requestError) {
        console.error("Erro ao carregar histórico do atendimento:", requestError);
      }
    }

    void loadTicketAnalytics();
    return () => { active = false; };
  }, [selectedTicket?.id, selectedTicket?.timeline, portfolio]);

  function openTaskInHub(task: AzureTaskDetail) {
    const route = task.workItemType === "Evolução" ? "/evolucoes" : "/correcoes";
    navigate(portfolioPath(`${route}?task=${task.id}`, portfolio));
  }

  /* =======================================================
     PERÍODO GLOBAL
  ======================================================= */

  const periodTickets =
    useMemo(() => {
      if (queue) return tickets.filter(t => inQueue(t, queue, reference));
      const start =
        startOfDay(
          effectiveStartDate
        );

      const end =
        endOfDay(
          effectiveEndDate
        );

      return tickets.filter(
        (ticket) => {
          if (ticket.isWithSimer !== true) return false;
          const created =
            new Date(
              ticket.createdDate
            );

          return (
            created >=
              start &&
            created <=
              end
          );
        }
      );
    }, [
      tickets, queue, reference,
      effectiveStartDate,
      effectiveEndDate,
    ]);

  /* =======================================================
     OPÇÕES DOS FILTROS
  ======================================================= */

  const statuses =
    useMemo(
      () =>
        uniqueValues(
          periodTickets,
          "status"
        ),
      [
        periodTickets,
      ]
    );

  const urgencies =
    useMemo(
      () =>
        uniqueValues(
          periodTickets,
          "urgency"
        ),
      [
        periodTickets,
      ]
    );

  const categories =
    useMemo(
      () =>
        uniqueValues(
          periodTickets,
          "category"
        ),
      [
        periodTickets,
      ]
    );

  // Responsável é um filtro da squad SIMER, não um catálogo de todos os
  // responsáveis encontrados nos tickets. Mantém a mesma regra das telas
  // Analistas e Desempenho e impede Produto/Desenvolvimento de aparecer aqui.
  const owners =
    useMemo(
      () =>
        SUPPORT_ANALYSTS.filter((analyst) =>
          periodTickets.some((ticket) => isSupportAnalystName(ticket.owner) && normalize(ticket.owner) === normalize(analyst))
        ),
      [
        periodTickets,
      ]
    );


  useEffect(() => {
    if (queue || initial || defaultAnalystApplied.current || !user?.name || sharedAnalysts.length > 0 || tickets.length === 0) return;
    if (searchParams.get("movidesk") || searchParams.get("task")) { defaultAnalystApplied.current = true; return; }
    const normalizedUser = normalize(user.name);
    const userParts = normalizedUser.split(/\s+/).filter((part) => part.length > 2 && !["de","da","do","dos","das"].includes(part));
    const match = owners.find((analyst) => {
      const normalizedAnalyst = normalize(analyst);
      return userParts.length > 0 && userParts.every((part) => normalizedAnalyst.includes(part));
    });
    defaultAnalystApplied.current = true;
    if (match) setSharedAnalysts([match]);
  }, [queue, initial, user?.name, sharedAnalysts.length, tickets.length, owners, searchParams, setSharedAnalysts]);

  const clients =
    useMemo(
      () =>
        uniqueValues(
          periodTickets,
          "client"
        ),
      [
        periodTickets,
      ]
    );

  const teams =
    useMemo(
      () =>
        uniqueValues(
          periodTickets,
          "ownerTeam"
        ).concat(uniqueValues(periodTickets, "team")).filter((value, index, values) => values.indexOf(value) === index),
      [
        periodTickets,
      ]
    );

  const services =
    useMemo(
      () =>
        uniqueValues(
          periodTickets,
          "service"
        ),
      [
        periodTickets,
      ]
    );

  const businessAreas = useMemo(() => uniqueValues(periodTickets, "businessArea"), [periodTickets]);
  const serviceLevel1Options = useMemo(() => uniqueValues(periodTickets, "serviceFirstLevel"), [periodTickets]);
  const serviceLevel3Options = useMemo(() => uniqueValues(periodTickets, "serviceThirdLevel"), [periodTickets]);
  const originOptions = useMemo(
    () => Array.from(new Set(periodTickets.map((ticket) => ticket.origin).filter((value): value is number => typeof value === "number"))).sort((a, b) => a - b).map(String),
    [periodTickets],
  );

  /* =======================================================
     FILTROS LOCAIS
  ======================================================= */

  const filteredTickets =
    useMemo(() => {
      const normalizedSearch =
        normalize(
          search.trim()
        );

      return periodTickets.filter(
        (ticket) => {
          if (favoritesOnly && !favorites.includes(ticket.movideskId)) return false;
          const matchesSearch =
            normalizedSearch ===
              "" ||
            normalize(
              String(
                ticket.movideskId
              )
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              String(
                ticket.id
              )
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.protocol
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.subject
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.client
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.contact
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.owner
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              (ticket.ownerTeam ?? ticket.team ?? null)
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.category
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.cause
            ).includes(
              normalizedSearch
            ) ||
            normalize(ticket.causeDetail).includes(normalizedSearch) ||
            normalize(ticket.origin != null ? String(ticket.origin) : null).includes(normalizedSearch) ||
            normalize(ticket.createdBy).includes(normalizedSearch) ||
            normalize(
              ticket.service
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.department
            ).includes(
              normalizedSearch
            ) ||
            normalize(ticket.serviceFirstLevel).includes(normalizedSearch) ||
            normalize(ticket.serviceSecondLevel).includes(normalizedSearch) ||
            normalize(ticket.serviceThirdLevel).includes(normalizedSearch) ||
            normalize(ticket.businessArea).includes(normalizedSearch) ||
            normalize(ticket.taskTitle).includes(normalizedSearch) ||
            normalize(ticket.taskType).includes(normalizedSearch) ||
            normalize(ticket.registeredVersion).includes(normalizedSearch) ||
            normalize(
              ticket.taskNumber !==
                null
                ? String(
                    ticket.taskNumber
                  )
                : null
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.taskStatus
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.deliveredVersion
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.title
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.state
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.assignedToName
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.criticality
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.module
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.process
            ).includes(
              normalizedSearch
            ) ||
            normalize(
              ticket.azureWorkItem?.deliveredVersion
            ).includes(
              normalizedSearch
            );

          const matchesStatus = !status.length || status.includes(ticket.status);
          const matchesUrgency = !urgency.length || Boolean(ticket.urgency && urgency.includes(ticket.urgency));
          const matchesCategory = !category.length || Boolean(ticket.category && category.includes(ticket.category));
          const matchesOwner = !owner.length || Boolean(ticket.owner && owner.includes(ticket.owner));
          const matchesClient = !client.length || Boolean(ticket.client && client.includes(ticket.client));
          const ticketTeam = ticket.ownerTeam ?? ticket.team;
          const matchesTeam = !team.length || Boolean(ticketTeam && team.includes(ticketTeam));
          const matchesService = !service.length || Boolean(ticket.service && service.includes(ticket.service));
          const matchesBusinessArea = !businessArea.length || Boolean(ticket.businessArea && businessArea.includes(ticket.businessArea));
          const matchesServiceLevel1 = !serviceLevel1.length || Boolean(ticket.serviceFirstLevel && serviceLevel1.includes(ticket.serviceFirstLevel));
          const matchesServiceLevel3 = !serviceLevel3.length || Boolean(ticket.serviceThirdLevel && serviceLevel3.includes(ticket.serviceThirdLevel));
          const matchesOrigin = !origin.length || (ticket.origin != null && origin.includes(String(ticket.origin)));

          const attention =
            getAttentionLevel(
              ticket
            );

          const matchesQuickFilter =
            quickFilter ===
              null ||
            quickFilter ===
              "all" ||
            (
              quickFilter ===
                "open" &&
              isOpen(
                ticket
              )
            ) ||
            (
              quickFilter ===
                "stopped" &&
              ticket.baseStatus ===
                "Stopped"
            ) ||
            (
              quickFilter ===
                "attention" &&
              (
                attention ===
                  "high" ||
                attention ===
                  "critical"
              )
            ) ||
            (
              quickFilter ===
                "unassigned" &&
              isOpen(
                ticket
              ) &&
              !ticket.owner
            );

          return (
            matchesSearch &&
            matchesStatus &&
            matchesUrgency &&
            matchesCategory &&
            matchesOwner &&
            matchesClient &&
            matchesTeam &&
            matchesService &&
            matchesBusinessArea &&
            matchesServiceLevel1 &&
            matchesServiceLevel3 &&
            matchesOrigin &&
            matchesQuickFilter
          );
        }
      );
    }, [
      periodTickets, favoritesOnly, favorites,
      search,
      status,
      urgency,
      category,
      owner,
      client,
      team,
      service,
      businessArea,
      serviceLevel1,
      serviceLevel3,
      origin,
      quickFilter,
    ]);

  /* =======================================================
     ORDENAÇÃO OPERACIONAL
  ======================================================= */

  const sortedTickets =
    useMemo(() => {
      const result =
        [
          ...filteredTickets,
        ];

      result.sort(
        (a, b) =>
          compareTickets(
            a,
            b,
            sortMode
          )
      );

      return result;
    }, [
      filteredTickets,
      sortMode,
    ]);

  const protocol = selectedTicket?.protocol?.trim();
  const hasSeparateProtocol = protocol && protocol.replace(/^#\s*/, "") !== String(selectedTicket?.movideskId);

  const paginatedTickets = useMemo(
    () => sortedTickets.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [sortedTickets, page, rowsPerPage],
  );

  useEffect(() => {
    if (loading) return;
    const lastPage = Math.max(0, Math.ceil(sortedTickets.length / rowsPerPage) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [loading, sortedTickets.length, rowsPerPage, page]);
  const fingerprint = JSON.stringify(view);
  const previousFilter = useRef(initial ? JSON.stringify({ ...view, owner: initial.owner, client: initial.client,
    period: initial.period, startDate: initial.startDate, endDate: initial.endDate }) : fingerprint);
  const restored = useRef(!initial);
  useLayoutEffect(() => {
    if (!initial || restored.current) return;
    restored.current = true;
    setSharedAnalysts(initial.owner);
    setGlobalClients(initial.client);
    setPeriod(initial.period);
    setStartDate(initial.startDate);
    setEndDate(initial.endDate);
  }, [initial, setSharedAnalysts, setGlobalClients, setPeriod, setStartDate, setEndDate]);
  useEffect(() => {
    if (!loading && previousFilter.current !== fingerprint) {
      setPage(0);
      if (table.current) table.current.scrollTop = 0;
      previousFilter.current = fingerprint;
    }
  }, [fingerprint, loading]);

  useLayoutEffect(() => {
    if (queue || loading) return;
    const element = table.current;
    const main = document.querySelector("main");
    if (initial) {
      if (element) element.scrollTo(initial.left, initial.tableTop);
      if (main && getComputedStyle(main).overflowY === "scroll" && main.scrollHeight > main.clientHeight) main.scrollTop = initial.top;
      else window.scrollTo(0, initial.top);
    }
  }, [initial, queue, loading]);
  useLayoutEffect(() => {
    if (queue || loading) return;
    const element = table.current;
    const main = document.querySelector("main");
    const save = () => writeLocal(scope, { ...JSON.parse(fingerprint), page, rowsPerPage,
      top: main?.scrollTop || window.scrollY, left: element?.scrollLeft ?? 0, tableTop: element?.scrollTop ?? 0 }, true);
    save();
    return () => { save(); };
  }, [scope, fingerprint, queue, loading, page, rowsPerPage]);

  /* =======================================================
     FILTROS ATIVOS
  ======================================================= */

  const activeFilterCount =
    (favoritesOnly ? 1 : 0) + (search.trim() ? 1 : 0) +
    [status, urgency, category, owner, client, team, service, businessArea, serviceLevel1, serviceLevel3, origin]
      .filter((values) => values.length > 0).length +
    (quickFilter ? 1 : 0);

  function clearFilters() {
    setFavoritesOnly(false);
    setSearch("");
    setStatus([]);
    setUrgency([]);
    setCategory([]);
    setOwner([]);
    setClient([]);
    setTeam([]);
    setService([]);
    setBusinessArea([]);
    setServiceLevel1([]);
    setServiceLevel3([]);
    setOrigin([]);
    setQuickFilter(
      null
    );
  }

  function activateQuickFilter(
    filter:
      Exclude<
        QuickFilter,
        null
      >
  ) {
    /*
     * Os KPIs representam a massa inteira do período.
     * Ao acioná-los, limpamos os filtros locais para que
     * a quantidade exibida no card seja exatamente igual
     * à quantidade apresentada na tabela.
     */
    setSearch("");
    setStatus([]);
    setUrgency([]);
    setCategory([]);
    setOwner([]);
    setClient([]);
    setTeam([]);
    setService([]);
    setBusinessArea([]);
    setServiceLevel1([]);
    setServiceLevel3([]);
    setOrigin([]);

    setQuickFilter(
      filter
    );
  }

  /* =======================================================
     GRUPOS EXECUTIVOS

     O número exibido no card é sempre exatamente a
     quantidade que será aberta ao clicar.
  ======================================================= */

  const executiveGroups =
    useMemo(() => {
      const open =
        periodTickets.filter(
          isOpen
        );

      const stopped =
        periodTickets.filter(
          (ticket) =>
            ticket.baseStatus ===
            "Stopped"
        );

      const highAttention =
        periodTickets.filter(
          (ticket) => {
            const level =
              getAttentionLevel(
                ticket
              );

            return (
              level ===
                "high" ||
              level ===
                "critical"
            );
          }
        );

      const withoutOwner =
        periodTickets.filter(
          (ticket) =>
            isOpen(
              ticket
            ) &&
            !ticket.owner
        );

      return {
        all:
          periodTickets,

        open,

        stopped,

        highAttention,

        withoutOwner,
      };
    }, [
      periodTickets,
    ]);

  /* =======================================================
     AÇÕES
  ======================================================= */

  async function copyTicketNumber(
    ticket:
      Ticket
  ) {
    try {
      await navigator.clipboard
        .writeText(
          String(
            ticket.movideskId
          )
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
    ticket:
      Ticket
  ) {
    const attention =
      getAttentionInfo(
        ticket
      );

    const serviceLevel =
      getOfficialServiceLevel(
        ticket
      );

    const summaryText =
      [
        `Ticket #${ticket.movideskId}`,
        ticket.subject,
        `Cliente: ${ticket.client ?? "—"}`,
        `Solicitante: ${ticket.contact ?? "—"}`,
        `Responsável: ${ticket.owner ?? "—"}`,
        `Squad: ${ticket.ownerTeam ?? ticket.team ?? "—"}`,
        `Categoria: ${ticket.category ?? "—"}`,
        `Causa: ${ticket.cause ?? "—"}`,
        `Serviço: ${ticket.service ?? "—"}`,
        `Urgência: ${ticket.urgency ?? "—"}`,
        `Status: ${ticket.status}`,
        `Prazo operacional: ${attention.label}`,
        `1ª resposta vence em: ${formatDate(
          ticket.firstResponseDueDate
        )}`,
        `1ª resposta dada em: ${formatDate(
          ticket.firstResponseDate
        )}`,
        `Resultado 1ª resposta: ${
          getFirstResponseDeadlineStatus(
            ticket
          ).label
        }`,
        `Meta 1ª resposta: ${
          serviceLevel.applicable &&
          isOfficialMeasuredCategory(ticket)
            ? formatServiceMinutes(
                serviceLevel.firstResponse.targetMinutes
              )
            : "Fora da medição"
        }`,
        `Meta solução: ${
          serviceLevel.applicable &&
          isOfficialMeasuredCategory(ticket)
            ? formatServiceMinutes(
                serviceLevel.resolution.targetMinutes
              )
            : "Fora da medição"
        }`,
      ].join(
        "\n"
      );

    try {
      await navigator.clipboard
        .writeText(
          summaryText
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
    ticket:
      Ticket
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
        loading={<ContentState kind="loading" title="Carregando tickets" minHeight={360} />}
      >
        {() => null}
      </AsyncState>
    );
  }

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <>
      {/* ===================================================
          CABEÇALHO
      =================================================== */}

      {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
      <PageHeader
        eyebrow="Operação"
        title="Tickets"
        description="Consulte, priorize e investigue os chamados sob responsabilidade da operação SIMER"
        meta={<>{periodTickets.length} {queue ? queueNames[queue] : "entrada(s) SIMER no período"} • {filteredTickets.length} após filtros</>}
        action={<Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <TextField select label="Carteira" size="small" value={portfolio} onChange={event => {
            const next = new URLSearchParams(searchParams);
            next.delete("movidesk"); next.delete("task");
            const value = portfolioUrlValue(event.target.value as Portfolio);
            if (value) next.set("carteira", value);
            else next.delete("carteira");
            setSearchParams(next);
          }}>
            <MenuItem value="production">Produção</MenuItem>
            <MenuItem value="implementation">Implantação</MenuItem>
            <MenuItem value="all">{portfolioLabels.all}</MenuItem>
          </TextField>
          {queue ? <Button onClick={() => navigate(portfolioPath("/operacao/tickets", portfolio))}>Sair da fila</Button> : <PeriodFilter />}
        </Stack>}
      />

      <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1, mb: 1.5, alignItems: "center" }}>
        {queue ? <Chip label={queueNames[queue] + " · sem limite de abertura"} /> : <>
          <TextField label="Nome da visão" size="small" value={viewName} onChange={e => setViewName(e.target.value.slice(0, 48))} />
          <Button disabled={!viewName.trim()} onClick={() => updateViews([{name: viewName.trim(), values: view}, ...savedViews.filter(x => x.name !== viewName.trim())])}>
            {savedViews.some(x => x.name === viewName.trim()) ? "Substituir visão" : "Salvar visão"}
          </Button>
          {savedViews.map(v => <Chip key={v.name} label={v.name} onClick={() => applyView(v.values)} onDelete={() => updateViews(savedViews.filter(x => x.name !== v.name))} />)}
        </>}
        <Button variant={favoritesOnly ? "contained" : "outlined"} onClick={() => setFavoritesOnly(!favoritesOnly)}>★ Favoritos ({favorites.length})</Button>
      </Stack>

      <KpiGrid sx={{mb: 1.5}}>
        <KpiCard
          title={queue ? queueNames[queue] : "Entradas no período"}
          value={
            executiveGroups
              .all.length
          }
          description={queue ? "Ativos na carteira" : `${variation(periodTickets.length, previousCount)} · anterior ${previousCount}`}
          info={queue ? "Fila do Início, independentemente da data de abertura." : "Comparação com os mesmos dias imediatamente anteriores. Fluxo de entrada: tickets criados no período e atualmente sob responsabilidade da operação SIMER. É o mesmo recorte operacional utilizado pelo Dashboard."}
          active={
            quickFilter ===
            "all"
          }
          onClick={() =>
            activateQuickFilter(
              "all"
            )
          }
        />

        <KpiCard
          title="Abertos"
          value={
            executiveGroups
              .open.length
          }
          description="Entradas do período ainda ativas"
          info="Estoque remanescente da coorte: dentre as entradas SIMER do período, quantas continuam New, InAttendance ou Stopped hoje. Não equivale ao Backlog atual do Dashboard, que inclui tickets ativos abertos antes do período."
          accent={
            semanticChartColors.normal
          }
          active={
            quickFilter ===
            "open"
          }
          onClick={() =>
            activateQuickFilter(
              "open"
            )
          }
        />

        <KpiCard
          title="Parados"
          value={
            executiveGroups
              .stopped.length
          }
          description="Dependem de atuação"
          info="Atendimentos cujo status-base está parado. Normalmente aguardam alguma condição antes de retomar o fluxo."
          accent={
            semanticChartColors.attention
          }
          active={
            quickFilter ===
            "stopped"
          }
          onClick={() =>
            activateQuickFilter(
              "stopped"
            )
          }
        />

        <KpiCard
          title="Alta atenção"
          value={
            executiveGroups
              .highAttention.length
          }
          description="Prazo crítico ou vencido"
          info="Atendimentos em nível crítico ou vencido conforme o cálculo operacional de prazo usado nesta fila."
          accent={
            semanticChartColors.overdue
          }
          active={
            quickFilter ===
            "attention"
          }
          onClick={() => {
            activateQuickFilter(
              "attention"
            );

            setSortMode(
              "priority"
            );
          }}
        />

        <KpiCard
          title="Sem responsável"
          value={
            executiveGroups
              .withoutOwner.length
          }
          description="Abertos sem analista"
          info="Atendimentos ainda abertos que não possuem responsável informado no snapshot atual."
          accent={
            executiveGroups
              .withoutOwner
              .length >
            0
              ? semanticChartColors.attention
              : aliareColors.green
          }
          active={
            quickFilter ===
            "unassigned"
          }
          onClick={() => {
            activateQuickFilter(
              "unassigned"
            );

            setSortMode(
              "priority"
            );
          }}
        />
      </KpiGrid>

      {/* ===================================================
          FILTROS COMPACTOS
      =================================================== */}

      <Card
        elevation={0}
        sx={{
          border:
            "1px solid",

          borderColor:
            "divider",

          borderRadius:
            2.25,

          mb:
            2,

          backgroundColor:
            "background.paper",

          boxShadow:
            "0 1px 2px rgba(16,24,40,0.035)",
        }}
      >
        <CardContent
          sx={{
            p: {
              xs:
                1.35,
              md:
                1.5,
            },

            "&:last-child":
              {
                pb: {
                  xs:
                    1.35,
                  md:
                    1.5,
                },
              },
          }}
        >
          <Stack
            direction={{
              xs:
                "column",
              md:
                "row",
            }}
            spacing={1}
            sx={{
              alignItems: {
                xs:
                  "stretch",
                md:
                  "center",
              },

              mb:
                1.25,
            }}
          >
            <TextField
              size="small"
              placeholder="Buscar por número, nome, assunto ou contexto do atendimento..."
              value={
                search
              }
              onChange={(
                event
              ) =>
                setSearch(
                  event.target
                    .value
                )
              }
              sx={{
                flex:
                  1,

                minWidth: {
                  md:
                    300,
                },
              }}
              slotProps={{
                htmlInput: { "aria-label": "Pesquisar tickets" },
                input: {
                  startAdornment:
                    (
                      <InputAdornment position="start">
                        <SearchOutlined
                          sx={{
                            fontSize:
                              19,

                            color:
                              "text.secondary",
                          }}
                        />
                      </InputAdornment>
                    ),
                },
              }}
            />

            <FormControl
              size="small"
              sx={{
                minWidth: {
                  xs:
                    "100%",
                  md:
                    190,
                },
              }}
            >
              <InputLabel id="tickets-select-1-label">
                Ordenar
              </InputLabel><Select labelId="tickets-select-1-label" inputProps={{ id: "tickets-select-1", "aria-labelledby": "tickets-select-1-label" }}
                value={
                  sortMode
                }
                label="Ordenar"
                onChange={(
                  event
                ) =>
                  setSortMode(
                    event.target
                      .value as
                      SortMode
                  )
                }
              >
                <MenuItem value="priority">
                  Prioridade operacional
                </MenuItem>

                <MenuItem value="newest">
                  Mais recentes
                </MenuItem>

                <MenuItem value="oldest">
                  Mais antigos
                </MenuItem>

                <MenuItem value="urgency">
                  Maior urgência
                </MenuItem>

                <MenuItem value="stopped">
                  Mais tempo parado
                </MenuItem>

                <MenuItem value="deadline">
                  Próximos do vencimento
                </MenuItem>
              </Select>
            </FormControl>

            <Button
              variant="outlined"
              startIcon={
                <TuneOutlined />
              }
              endIcon={
                showMoreFilters
                  ? (
                      <ExpandLessOutlined />
                    )
                  : (
                      <ExpandMoreOutlined />
                    )
              }
              onClick={() =>
                setShowMoreFilters(
                  (current) =>
                    !current
                )
              }
              sx={{
                minWidth:
                  150,

                whiteSpace:
                  "nowrap",
              }}
            >
              Mais filtros
              {activeFilterCount >
              0
                ? ` (${activeFilterCount})`
                : ""}
            </Button>

            <Button
              variant="text"
              disabled={
                activeFilterCount ===
                0
              }
              onClick={
                clearFilters
              }
              sx={{
                whiteSpace:
                  "nowrap",

                color:
                  "text.secondary",
              }}
            >
              Limpar
            </Button>
          </Stack>

          {/* FILTROS PRINCIPAIS */}

          <Box
            sx={{
              display:
                "grid",

              gridTemplateColumns: {
                xs:
                  "1fr",
                sm:
                  "repeat(2, minmax(0, 1fr))",
                lg:
                  "repeat(4, minmax(0, 1fr))",
              },

              gap:
                1,
            }}
          >
            <FilterSelect
              label="Status"
              value={
                status
              }
              options={
                statuses
              }
              onChange={
                setStatus
              }
            />

            <FilterSelect
              label="Urgência"
              value={
                urgency
              }
              options={
                urgencies
              }
              onChange={
                setUrgency
              }
            />

            <FilterSelect
              label="Cliente"
              value={
                client
              }
              options={
                clients
              }
              onChange={
                setClient
              }
            />

            <FilterSelect
              label="Responsável"
              value={
                owner
              }
              options={
                owners
              }
              onChange={
                setOwner
              }
            />
          </Box>

          {/* FILTROS AVANÇADOS */}

          {showMoreFilters && (
            <Box
              sx={{
                display:
                  "grid",

                gridTemplateColumns: {
                  xs:
                    "1fr",
                  sm:
                    "repeat(2, minmax(0, 1fr))",
                  lg:
                    "repeat(3, minmax(0, 1fr))",
                },

                gap:
                  1,

                mt:
                  1,
              }}
            >
              <FilterSelect
                label="Categoria"
                value={
                  category
                }
                options={
                  categories
                }
                onChange={
                  setCategory
                }
              />

              <FilterSelect
                label="Squad"
                value={
                  team
                }
                options={
                  teams
                }
                onChange={
                  setTeam
                }
              />

              <FilterSelect
                label="Serviço"
                value={
                  service
                }
                options={
                  services
                }
                onChange={
                  setService
                }
              />

              <FilterSelect label="Área de negócio" value={businessArea} options={businessAreas} onChange={setBusinessArea} />

              <FilterSelect label="Serviço N1" value={serviceLevel1} options={serviceLevel1Options} onChange={setServiceLevel1} />

              <FilterSelect label="Serviço N3" value={serviceLevel3} options={serviceLevel3Options} onChange={setServiceLevel3} />

              <FilterSelect label="Origem" value={origin} options={originOptions} onChange={setOrigin} />
            </Box>
          )}

          <Stack
            direction={{
              xs:
                "column",
              sm:
                "row",
            }}
            spacing={1}
            sx={{
              mt:
                1.25,

              alignItems: {
                xs:
                  "flex-start",
                sm:
                  "center",
              },

              justifyContent:
                "space-between",
            }}
          >
            <Typography
              variant="body2"
              color="text.secondary"
            >
              Exibindo{" "}
              <Box
                component="span"
                sx={{
                  color:
                    "text.primary",

                  fontWeight:
                    800,
                }}
              >
                {
                  sortedTickets.length
                }
              </Box>{" "}
              de{" "}
              <Box
                component="span"
                sx={{
                  color:
                    "text.primary",

                  fontWeight:
                    800,
                }}
              >
                {
                  periodTickets.length
                }
              </Box>{" "}
              ticket(s)
            </Typography>

            <Stack
              direction="row"
              spacing={0.75}
              sx={{
                flexWrap:
                  "wrap",

                gap:
                  0.75,
              }}
            >
              {quickFilter && (
                <Chip
                  size="small"
                  label={
                    getQuickFilterLabel(
                      quickFilter
                    )
                  }
                  onDelete={() =>
                    setQuickFilter(
                      null
                    )
                  }
                  sx={{
                    color:
                      aliareColors.greenDark,

                    border:
                      "1px solid rgba(24,199,122,0.30)",

                    backgroundColor:
                      "rgba(24,199,122,0.06)",
                  }}
                />
              )}

              {activeFilterCount >
                0 && (
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${activeFilterCount} filtro(s) ativo(s)`}
                  sx={{
                    color:
                      aliareColors.greenDark,

                    borderColor:
                      "rgba(24,199,122,0.30)",

                    backgroundColor:
                      "rgba(24,199,122,0.05)",
                  }}
                />
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* ===================================================
          TABELA OPERACIONAL
      =================================================== */}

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
        <Box
          sx={{
            px:
              2,

            py:
              1.35,

            borderBottom:
              "1px solid",

            borderColor:
              "divider",
          }}
        >
          <Stack
            direction={{
              xs:
                "column",
              sm:
                "row",
            }}
            sx={{
              justifyContent:
                "space-between",

              alignItems: {
                xs:
                  "flex-start",
                sm:
                  "center",
              },

              gap:
                1,
            }}
          >
            <Box>
              <Typography
                sx={{
                  fontWeight:
                    800,

                  fontSize:
                    "1rem",
                }}
              >
                Fila operacional
              </Typography>

              <Typography
                variant="caption"
                color="text.secondary"
              >
                Priorização baseada no prazo oficial, urgência e contexto operacional
              </Typography>
            </Box>

            <Typography
              variant="caption"
              sx={{
                color:
                  aliareColors.greenDark,

                fontWeight:
                  700,
              }}
            >
              Clique em um atendimento para investigar
            </Typography>
          </Stack>
        </Box>

        <TableContainer ref={table} sx={{ maxHeight: "68vh" }}>
          <Table stickyHeader
            size="small"
            sx={{
              tableLayout: "fixed",
              minWidth: 1160,
            }}
          >
            <TableHead
              sx={{
                backgroundColor:
                  "action.hover",

                "& .MuiTableCell-root":
                  {
                    color:
                      "text.secondary",

                    fontSize:
                      "0.72rem",

                    fontWeight:
                      800,

                    letterSpacing:
                      "0.02em",

                    borderBottomColor:
                      "divider",
                  },
              }}
            >
              <TableRow>
                <TicketColumns storageKey={scope + ":widths"} />
              </TableRow>
            </TableHead>

            <TableBody>
              {paginatedTickets.map(
                (ticket) => {
                  const attention =
                    getAttentionInfo(
                      ticket
                    );

                  return (
                    <TableRow
                      key={
                        ticket.id
                      }
                      hover
                      onClick={() =>
                        setSelectedTicket(
                          ticket
                        )
                      }
                      sx={{
                        cursor:
                          "pointer",

                        "& > td:first-of-type":
                          {
                            borderLeft:
                              `3px solid ${attention.color}`,
                          },

                        "&:hover":
                          {
                            backgroundColor:
                              "action.hover",
                          },
                      }}
                    >
                      <TableCell sx={{ pr: 0.5 }}>
                        <Box
                          sx={{
                            display: "grid",
                            gridTemplateColumns: "minmax(max-content, 1fr) auto auto",
                            alignItems: "center",
                            columnGap: "2px",
                            whiteSpace: "nowrap",
                            "& .MuiIconButton-root": { width: 25, height: 25, color: "text.secondary" },
                          }}
                        >
                          <Typography component="span" sx={{ fontWeight: 800, fontSize: "0.82rem" }}>
                            #{ticket.movideskId}
                          </Typography>
                          <IconButton
                            size="small"
                            title="Copiar número"
                            aria-label={`Copiar número do ticket ${ticket.movideskId}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              void copyTicketNumber(ticket);
                            }}
                          >
                            <ContentCopyOutlined sx={{ fontSize: 14 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            title="Abrir no Movidesk"
                            aria-label={`Abrir ticket ${ticket.movideskId} no Movidesk`}
                            onClick={(event) => {
                              event.stopPropagation();
                              openMovideskTicket(ticket);
                            }}
                          >
                            <OpenInNewOutlined sx={{ fontSize: 15 }} />
                          </IconButton>
                        </Box>
                      </TableCell>

                      <TableCell>
                        <Typography
                          title={
                            ticket.subject
                          }
                          sx={{
                            fontWeight:
                              650,

                            fontSize:
                              "0.83rem",

                            overflow:
                              "hidden",

                            textOverflow:
                              "ellipsis",

                            display:
                              "-webkit-box",

                            WebkitLineClamp:
                              2,

                            WebkitBoxOrient:
                              "vertical",
                          }}
                        >
                          {ticket.subject}
                        </Typography>

                        <Typography
                          variant="caption"
                          color="text.secondary"
                          title={
                            ticket.client ??
                            undefined
                          }
                          sx={{
                            display:
                              "block",

                            mt:
                              0.25,

                            overflow:
                              "hidden",

                            textOverflow:
                              "ellipsis",

                            whiteSpace:
                              "nowrap",
                          }}
                        >
                          {ticket.client ??
                            "Sem cliente"}
                          {ticket.category
                            ? ` · ${ticket.category}`
                            : ""}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <Typography
                          sx={{
                            fontWeight:
                              650,

                            fontSize:
                              "0.8rem",

                            overflow:
                              "hidden",

                            textOverflow:
                              "ellipsis",

                            whiteSpace:
                              "nowrap",
                          }}
                          title={
                            ticket.owner ??
                            undefined
                          }
                        >
                          {ticket.owner ??
                            "Sem responsável"}
                        </Typography>

                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{
                            display:
                              "block",

                            mt:
                              0.15,

                            overflow:
                              "hidden",

                            textOverflow:
                              "ellipsis",

                            whiteSpace:
                              "nowrap",
                          }}
                        >
                          {ticket.ownerTeam ?? ticket.team ?? "Sem squad"}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <StatusChip
                          status={
                            ticket.status
                          }
                          baseStatus={
                            ticket.baseStatus
                          }
                        />
                      </TableCell>

                      <TableCell>
                        <UrgencyChip
                          urgency={
                            ticket.urgency
                          }
                        />
                      </TableCell>

                      <TableCell>
                        <DevelopmentSummary
                          ticket={
                            ticket
                          }
                        />
                      </TableCell>

                      <TableCell>
                        <AttentionChip
                          ticket={
                            ticket
                          }
                        />
                        {inQueue(ticket, "abertos", clock) && <SolutionCountdown ticket={ticket} now={clock} />}
                      </TableCell>

                      <TableCell
                        align="right"
                      >
                        <Typography
                          variant="body2"
                          sx={{
                            fontWeight:
                              attention.level ===
                                "critical" ||
                              attention.level ===
                                "high"
                                ? 800
                                : 600,

                            color:
                              attention.level ===
                                "critical"
                                ? semanticChartColors.overdue
                                : "text.primary",
                          }}
                        >
                          {
                            getTicketAge(
                              ticket
                            )
                          }
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                }
              )}

              {sortedTickets.length ===
                0 && (
                <TableRow>
                  <TableCell
                    colSpan={
                      8
                    }
                    align="center"
                  >
                    <ContentState kind="empty" title="Nenhum ticket encontrado"
                      description={queue ? "Revise os filtros ou saia da fila do Início." : "Altere a carteira, o período ou os filtros."}
                      onEmptyAction={activeFilterCount ? clearFilters : undefined} />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <TablePagination
          component="div"
          count={sortedTickets.length}
          page={page}
          onPageChange={(_event, nextPage) => setPage(nextPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(event) => {
            setRowsPerPage(Number(event.target.value));
            setPage(0);
          }}
          rowsPerPageOptions={[10, 25, 50, 100]}
        />
      </Card>

      {/* ===================================================
          DRAWER GERENCIAL
      =================================================== */}

      <DetailDrawer
        open={
          Boolean(
            selectedTicket
          )
        }
        onClose={() =>
          setSelectedTicket(
            null
          )
        }
        ModalProps={{ disableEnforceFocus: true }}
        title={selectedTicket ? "Ticket #" + selectedTicket.movideskId : "Atendimento"}
      >
        <Box sx={{ minWidth: 0 }}>
          {selectedTicket && (
            <>

              <Stack
                direction="row"
                spacing={0.75}
                sx={{
                  mt:
                    1.75,

                  flexWrap:
                    "wrap",

                  gap:
                    0.75,
                }}
              >
                <StatusChip
                  status={
                    selectedTicket.status
                  }
                  baseStatus={
                    selectedTicket.baseStatus
                  }
                />

                <UrgencyChip
                  urgency={
                    selectedTicket.urgency
                  }
                />

                <AttentionChip
                  ticket={
                    selectedTicket
                  }
                />
              </Stack>

              <Typography
                sx={{
                  mt:
                    2,

                  fontWeight:
                    750,

                  fontSize:
                    "1rem",

                  lineHeight:
                    1.5,
                }}
              >
                {
                  selectedTicket.subject
                }
              </Typography>

              <Typography
                variant="body2"
                color="text.secondary"
                sx={{
                  mt:
                    0.4,
                }}
              >
                {selectedTicket.client ??
                  "Sem cliente"}
              </Typography>

              <Box sx={{ mt: 2 }}>
                <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 900 }}>Ações rápidas</Typography>
                <Box sx={{ mt: .45, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" }, gap: .8 }}>
                  <Button size="small" onClick={() => {
                    const id = selectedTicket.movideskId;
                    const next = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id];
                    if (writeLocal(scope + ":stars", next)) setFavorites(next);
                    else setCopyMessage("Não foi possível salvar os favoritos.");
                  }}>{favorites.includes(selectedTicket.movideskId) ? "★ Desfavoritar" : "☆ Favoritar"}</Button>
                  <Button size="small" onClick={() => void copyText(window.location.origin + ticketPath(selectedTicket.movideskId))}>Copiar link</Button>
                  <Button size="small" onClick={() => void copyText([
                    `#${selectedTicket.movideskId} · ${selectedTicket.subject}`,
                    [selectedTicket.client, selectedTicket.owner, selectedTicket.status, selectedTicket.urgency].filter(Boolean).join(" · "),
                    selectedTicket.slaPaused ? "SLA pausado" : solutionDeadline(selectedTicket) && "Prazo " + formatDate(solutionDeadline(selectedTicket)),
                    window.location.origin + ticketPath(selectedTicket.movideskId),
                  ].filter(Boolean).join("\n"))}>Resumo para Teams</Button>
                  <Button size="small" variant="contained" startIcon={<ShareOutlined />} onClick={() => window.dispatchEvent(new CustomEvent("techlead-hub:share-chat", { detail: { label: "Ticket", recordId: selectedTicket.movideskId, title: selectedTicket.subject, client: selectedTicket.client, status: selectedTicket.status, path: portfolioPath(`/operacao/tickets?movidesk=${selectedTicket.movideskId}`, portfolio) } }))}>Compartilhar</Button>
                  <Button size="small" variant="outlined" startIcon={<ShareOutlined />} onClick={() => navigate(`/chat?contextTicket=${encodeURIComponent(String(selectedTicket.movideskId))}&contextTitle=${encodeURIComponent(selectedTicket.subject)}&contextClient=${encodeURIComponent(selectedTicket.client ?? "")}`)}>Abrir sala</Button>
                  <Button size="small" variant="outlined" endIcon={<OpenInNewOutlined />} onClick={() => openMovideskTicket(selectedTicket)}>Abrir origem</Button>
                  <Button size="small" variant="outlined" startIcon={<SearchOutlined />} onClick={() => navigate(`/investigacao?q=${selectedTicket.movideskId}`)}>Investigar</Button>
                </Box>
                <Button size="small" startIcon={<MoreHorizOutlined />} onClick={(event) => setTicketActionsAnchor(event.currentTarget)} sx={{ mt: .55, px: .5 }}>Mais ações</Button>
                <Menu anchorEl={ticketActionsAnchor} open={Boolean(ticketActionsAnchor)} onClose={() => setTicketActionsAnchor(null)}>
                  <MenuItem onClick={() => { setTicketActionsAnchor(null); void copyTicketSummary(selectedTicket); }}><ContentCopyOutlined sx={{ mr: 1, fontSize: 18 }} />Copiar resumo</MenuItem>
                  <MenuItem onClick={() => { setTicketActionsAnchor(null); const context = [selectedTicket.subject, selectedTicket.category, selectedTicket.cause, selectedTicket.serviceFirstLevel, selectedTicket.serviceSecondLevel, selectedTicket.serviceThirdLevel, selectedTicket.justification].filter(Boolean).join(" "); navigate(`/investigacao?q=${encodeURIComponent(context)}&ticket=${selectedTicket.movideskId}`); }}><AccountTreeOutlined sx={{ mr: 1, fontSize: 18 }} />Investigar no Mapa</MenuItem>
                </Menu>
              </Box>
              <Divider
                sx={{
                  my:
                    2.25,
                }}
              />

              {/* VISÃO OPERACIONAL */}

              <SectionTitle>
                Visão operacional
              </SectionTitle>

              <Box
                sx={{
                  display:
                    "grid",

                  gridTemplateColumns:
                    {
                      xs:
                        "1fr",
                      sm:
                        "1fr 1fr",
                    },

                  gap:
                    1.5,

                  mb:
                    2.25,
                }}
              >
                <TicketField
                  label="Idade"
                  value={
                    getTicketAge(
                      selectedTicket
                    )
                  }
                />

                <TicketField
                  label="Tempo parado"
                  value={
                    formatMinutes(
                      selectedTicket.stoppedMinutes
                    )
                  }
                />
                <TicketField label="Tempo parado útil" value={formatMinutes(selectedTicket.stoppedWorkingMinutes ?? null)} />

                <TicketField
                  label="Responsável"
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
                  label="Perfil de prazo"
                  value="Padrão"
                />

                <TicketField
                  label="Regra aplicada"
                  value={
                    getOfficialRuleLabel(
                      selectedTicket
                    )
                  }
                />

                <TicketField
                  label="Meta 1ª resposta"
                  value={
                    getOfficialTargetLabel(
                      selectedTicket,
                      "firstResponse"
                    )
                  }
                />

                <TicketField
                  label="Meta solução"
                  value={
                    getOfficialTargetLabel(
                      selectedTicket,
                      "resolution"
                    )
                  }
                />
              </Box>

              <Divider
                sx={{
                  mb:
                    2.25,
                }}
              />

              {/* PRAZOS OFICIAIS */}

              <SectionTitle>
                Prazos do atendimento
              </SectionTitle>

              <Stack
                spacing={1}
                sx={{
                  mb:
                    2.25,
                }}
              >
                <DeadlineStatusRow
                  label="Primeira resposta"
                  status={
                    getFirstResponseDeadlineStatus(
                      selectedTicket
                    )
                  }
                />

                <DeadlineStatusRow
                  label="Conclusão"
                  status={
                    getResolutionDeadlineStatus(
                      selectedTicket
                    )
                  }
                />
              </Stack>

              <Divider
                sx={{
                  mb:
                    2.25,
                }}
              />

              {/* CLASSIFICAÇÃO */}

              <SectionTitle>
                Classificação
              </SectionTitle>

              <Box
                sx={{
                  display:
                    "grid",

                  gridTemplateColumns:
                    {
                      xs:
                        "1fr",
                      sm:
                        "1fr 1fr",
                    },

                  gap:
                    1.5,

                  mb:
                    2.25,
                }}
              >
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
                <TicketField label="Detalhe da causa" value={selectedTicket.causeDetail} />
                <TicketField label="Origem" value={selectedTicket.origin} />

                <TicketField label="Serviço principal" value={selectedTicket.serviceFirstLevel ?? selectedTicket.department} />
                <TicketField label="Serviço secundário" value={selectedTicket.serviceSecondLevel ?? selectedTicket.service} />
                <TicketField label="Serviço detalhado" value={selectedTicket.serviceThirdLevel} />
                <TicketField label="Área de negócio" value={selectedTicket.businessArea} />
                <TicketField label="Criado por" value={selectedTicket.createdBy} />

                <TicketField
                  label="Solicitante"
                  value={
                    selectedTicket.contact
                  }
                />

                {hasSeparateProtocol && <TicketField label="Protocolo" value={protocol} />}
              </Box>

              <Divider
                sx={{
                  mb:
                    2.25,
                }}
              />

              {/* DATAS */}

              <SectionTitle>
                Datas
              </SectionTitle>

              <Box
                sx={{
                  display:
                    "grid",

                  gridTemplateColumns:
                    {
                      xs:
                        "1fr",
                      sm:
                        "1fr 1fr",
                    },

                  gap:
                    1.5,

                  mb:
                    2.25,
                }}
              >
                <TicketField
                  label="Abertura"
                  value={
                    formatDate(
                      selectedTicket.createdDate
                    )
                  }
                />

                <TicketField
                  label="Vencimento"
                  value={
                    formatDate(
                      selectedTicket.dueDate
                    )
                  }
                />

                <TicketField
                  label="Primeira resposta"
                  value={
                    formatDate(
                      selectedTicket.firstResponseDate
                    )
                  }
                />

                <TicketField
                  label="Prazo da 1ª resposta"
                  value={
                    formatDate(
                      selectedTicket.firstResponseDueDate
                    )
                  }
                />

                <TicketField
                  label="Resolução"
                  value={
                    formatDate(
                      selectedTicket.resolvedDate
                    )
                  }
                />

                <TicketField
                  label="Fechamento"
                  value={formatDate(selectedTicket.closedDate)}
                />
                <TicketField label="Cancelamento" value={formatDate(selectedTicket.canceledDate)} />
                <TicketField label="Reabertura" value={formatDate(selectedTicket.reopenedDate)} />
                <TicketField label="Última ação" value={formatDate(selectedTicket.lastActionDate)} />
                <TicketField label="Última atualização" value={formatDate(selectedTicket.lastUpdate)} />
                <TicketField label="Quantidade de ações" value={selectedTicket.actionCount} />
                <TicketField label="Apontamentos de tempo" value={selectedTicket.timeAppointmentSummary?.count ?? null} />
                <TicketField label="Horas apontadas" value={selectedTicket.timeAppointmentSummary?.accountedHours != null ? `${selectedTicket.timeAppointmentSummary.accountedHours.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}h` : null} />
                <TicketField label="Trocas de responsável" value={selectedTicket.historySummary?.ownerChanges ?? selectedTicket.ownerHandoffs} />
                <TicketField label="Mudanças de status" value={selectedTicket.historySummary?.statusChanges ?? null} />
                <TicketField label="Quantidade de reaberturas" value={selectedTicket.reopenCount} />
                <TicketField label="Resolvido no primeiro contato" value={selectedTicket.resolvedInFirstCall === null ? "Não informado" : selectedTicket.resolvedInFirstCall ? "Sim" : "Não"} />
                <TicketField label="CSAT" value={selectedTicket.satisfactionScore != null ? `${selectedTicket.satisfactionScore}/5` : null} />
                <TicketField label="Data do CSAT" value={formatDate(selectedTicket.satisfactionDate ?? null)} />
                <TicketField label="Fonte CSAT" value={selectedTicket.satisfactionSource === "MovideskSurveyResponse" ? "Pesquisa de Satisfação Movidesk" : null} />
                <TicketField label="Fonte da importação" value={selectedTicket.importSource} />
                <TicketField label="Importado em" value={formatDate(selectedTicket.importedAt ?? null)} />
              </Box>

              {/* JUSTIFICATIVA */}

              {selectedTicket.satisfactionComment && (
                <Box sx={{ mb:2.25, p:1.5, border:"1px solid", borderColor:"divider", borderRadius:2 }}>
                  <Typography variant="caption" color="text.secondary">Comentário CSAT</Typography>
                  <Typography variant="body2" sx={{ mt:.5, whiteSpace:"pre-wrap" }}>{selectedTicket.satisfactionComment}</Typography>
                </Box>
              )}

              {selectedTicket.justification && (
                <>
                  <Divider
                    sx={{
                      mb:
                        2.25,
                    }}
                  />

                  <SectionTitle>
                    Justificativa
                  </SectionTitle>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{
                      mb:
                        2.25,

                      whiteSpace:
                        "pre-wrap",
                    }}
                  >
                    {
                      selectedTicket.justification
                    }
                  </Typography>
                </>
              )}

              {Boolean(selectedTicket.timeline?.length) && (
                <>
                  <Divider sx={{ mb: 2.25 }} />
                  <SectionTitle>Linha do tempo do atendimento</SectionTitle>
                  <Stack spacing={1} sx={{ mb: 2.25 }}>
                    {selectedTicket.timeline!.slice(-12).reverse().map((entry, index) => (
                      <Box key={`${entry.date}-${entry.type}-${index}`} sx={{ borderLeft: "3px solid", borderColor: entry.type === "Satisfação" ? "warning.main" : "primary.main", pl: 1.5, py: 0.5 }}>
                        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                          <Chip size="small" label={entry.type} />
                          <Typography variant="body2" sx={{ fontWeight: 750 }}>{entry.title}</Typography>
                          <Typography variant="caption" color="text.secondary">{formatDate(entry.date)}</Typography>
                        </Stack>
                        {entry.author && <Typography variant="caption" color="text.secondary">Por {entry.author}</Typography>}
                        {entry.description && <Typography variant="body2" sx={{ mt: 0.4, whiteSpace: "pre-wrap" }}>{entry.description}</Typography>}
                      </Box>
                    ))}
                  </Stack>
                </>
              )}

              {/* DESENVOLVIMENTO / AZURE DEVOPS */}

              {(selectedTicket.taskNumber ||
                selectedTicket.taskStatus ||
                selectedTicket.taskTitle ||
                selectedTicket.taskType ||
                selectedTicket.registeredVersion ||
                selectedTicket.deliveredVersion) && (
                <>
                  <Divider sx={{ mb: 2.25 }} />

                  <SectionTitle>
                    Desenvolvimento
                  </SectionTitle>

                  {azureTaskLoading && (
                    <Alert severity="info" sx={{ mb: 1.5 }}>
                      Carregando dados atuais da Task no Azure DevOps...
                    </Alert>
                  )}

                  {azureTaskError && (
                    <Alert severity="warning" sx={{ mb: 1.5 }}>
                      {azureTaskError}
                    </Alert>
                  )}

                  {azureTask ? (
                    <Card
                      variant="outlined"
                      sx={{
                        borderRadius: 2,
                        borderColor: azureTask.blockedProcess
                          ? semanticChartColors.overdue
                          : "divider",
                        backgroundColor: "action.hover",
                      }}
                    >
                      <CardContent sx={{ "&:last-child": { pb: 2 } }}>
                        <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                              {azureTask.workItemType}
                            </Typography>
                            <Typography sx={{ fontWeight: 800, mt: 0.2 }}>
                              Task #{azureTask.id}
                            </Typography>
                            <Typography variant="body2" sx={{ mt: 0.35, fontWeight: 650 }}>
                              {azureTask.title}
                            </Typography>
                          </Box>
                          <Chip size="small" variant="outlined" label={azureTask.state} />
                        </Stack>

                        <Stack direction="row" spacing={0.65} sx={{ mt: 1.25, flexWrap: "wrap", gap: 0.65 }}>
                          {azureTask.criticality && <Chip size="small" label={azureTask.criticality} variant="outlined" />}
                          {azureTask.prioritized && <Chip size="small" label="Priorizada" variant="outlined" />}
                          {azureTask.blockedProcess && <Chip size="small" label="Processo bloqueado" color="error" variant="outlined" />}
                          {azureTask.deliveredVersion && <Chip size="small" label={`Versão ${azureTask.deliveredVersion}`} variant="outlined" />}
                        </Stack>

                        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5, mt: 1.5 }}>
                          <TicketField label="Responsável Azure" value={azureTask.assignedToName} />
                          <TicketField label="Cliente Azure" value={azureTask.client} />
                          <TicketField label="Módulo" value={azureTask.module} />
                          <TicketField label="Processo" value={azureTask.process} />
                          <TicketField label="Último movimento" value={formatDate(azureTask.stateChangedAt ?? azureTask.azureChangedAt)} />
                          <TicketField label="Movidesk informado na Task" value={azureTask.movideskTicket ? `#${azureTask.movideskTicket}` : null} />
                        </Box>

                        <Stack direction="row" spacing={0.75} sx={{ mt: 1.6, flexWrap: "wrap", gap: 0.75 }}>
                          <Button size="small" variant="contained" onClick={() => openTaskInHub(azureTask)}>
                            {azureTask.workItemType === "Evolução" ? "Ver Evolução" : "Ver Correção"}
                          </Button>
                          {azureTask.azureWebUrl && (
                            <Button
                              size="small"
                              variant="outlined"
                              endIcon={<OpenInNewOutlined />}
                              onClick={() => window.open(azureTask.azureWebUrl ?? "", "_blank", "noopener,noreferrer")}
                            >
                              Abrir no Azure
                            </Button>
                          )}
                        </Stack>
                      </CardContent>
                    </Card>
                  ) : !azureTaskLoading && (
                    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}>
                      <TicketField label="Tarefa" value={selectedTicket.taskNumber ? `#${selectedTicket.taskNumber}` : null} />
                      <TicketField label="Tipo da Tarefa" value={selectedTicket.taskType} />
                      <TicketField label="Título da Tarefa" value={selectedTicket.taskTitle} />
                      <TicketField label="Status da Tarefa (Movidesk)" value={selectedTicket.taskStatus} />
                      <TicketField label="Versão de cadastro" value={selectedTicket.registeredVersion} />
                      <TicketField label="Versão entregue" value={selectedTicket.deliveredVersion} />
                      {selectedTicket.taskUrl && (
                        <Button
                          size="small"
                          variant="outlined"
                          endIcon={<OpenInNewOutlined />}
                          onClick={() => window.open(selectedTicket.taskUrl ?? "", "_blank", "noopener,noreferrer")}
                        >
                          Abrir Tarefa no Azure
                        </Button>
                      )}
                    </Box>
                  )}
                </>
              )}
            </>
          )}
        </Box>
      </DetailDrawer>

      <Snackbar
        open={
          Boolean(
            copyMessage
          )
        }
        autoHideDuration={
          2600
        }
        onClose={() =>
          setCopyMessage(
            ""
          )
        }
        message={
          copyMessage
        }
      />
    </>
  );
}

/* =========================================================
   KPI
========================================================= */

function KpiCard({
  title,
  value,
  description,
  info,
  accent = aliareColors.green,
  active = false,
  onClick,
}: KpiCardProps) {
  return (
    <ExecutiveKpiCard
      title={title}
      value={value}
      subtitle={description}
      info={info}
      accent={accent}
      active={active}
      onClick={onClick}
    />
  );
}

/* =========================================================
   SELECT
========================================================= */

function FilterSelect({ label, value, options, onChange }: FilterSelectProps) {
  const id = useId();
  return <FormControl fullWidth size="small"><InputLabel shrink id={`${id}-label`}>{label}</InputLabel><Select labelId={`${id}-label`} inputProps={{ id, "aria-labelledby": `${id}-label` }} notched multiple displayEmpty value={value} label={label}
      onChange={(event) => { const next = typeof event.target.value === "string" ? event.target.value.split(",") : event.target.value; onChange(next.includes("__all__") ? (options.every((item) => value.includes(item)) ? [] : [...options]) : next.filter((item) => item !== "__all__")); }}
      renderValue={(selected) => !selected.length ? "Todos" : selected.length === 1 ? selected[0] : `${selected.length} selecionados`}>
      <MenuItem value="__all__"><Checkbox size="small" checked={options.length > 0 && value.length === options.length} indeterminate={value.length > 0 && value.length < options.length} />Todos</MenuItem>
      {options.map((option) => <MenuItem key={option} value={option}><Checkbox size="small" checked={value.includes(option)} />{option}</MenuItem>)}
    </Select>
  </FormControl>;
}

/* =========================================================
   DESENVOLVIMENTO / AZURE
========================================================= */

function DevelopmentSummary({
  ticket,
}: {
  ticket:
    Ticket;
}) {
  const azure =
    ticket.azureWorkItem;

  if (azure) {
    const shortType =
      azure.workItemType ===
        "Evolução"
        ? "Evolução"
        : "Correção";

    return (
      <Box
        sx={{
          minWidth:
            0,
        }}
      >
        <Stack
          direction="row"
          spacing={0.5}
          sx={{
            alignItems:
              "center",
            flexWrap:
              "wrap",
            gap:
              0.5,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight:
                800,
              color:
                "text.primary",
            }}
          >
            #{azure.id}
          </Typography>

          <Chip
            size="small"
            variant="outlined"
            label={
              shortType
            }
            sx={{
              height:
                21,
              fontSize:
                "0.68rem",
            }}
          />
        </Stack>

        <Typography
          variant="caption"
          title={
            azure.state
          }
          sx={{
            display:
              "block",
            mt:
              0.25,
            color:
              aliareColors.greenDark,
            fontWeight:
              700,
            overflow:
              "hidden",
            textOverflow:
              "ellipsis",
            whiteSpace:
              "nowrap",
          }}
        >
          {azure.state}
        </Typography>

        {(azure.deliveredVersion ||
          azure.criticality) && (
          <Typography
            variant="caption"
            color="text.secondary"
            title={[
              azure.deliveredVersion,
              azure.criticality,
            ]
              .filter(Boolean)
              .join(" · ")}
            sx={{
              display:
                "block",
              mt:
                0.1,
              overflow:
                "hidden",
              textOverflow:
                "ellipsis",
              whiteSpace:
                "nowrap",
            }}
          >
            {[
              azure.deliveredVersion,
              azure.criticality,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
        )}
      </Box>
    );
  }

  if (ticket.taskNumber) {
    return (
      <Box>
        <Typography
          variant="caption"
          sx={{
            fontWeight:
              750,
          }}
        >
          #{ticket.taskNumber}
        </Typography>

        <Typography
          variant="caption"
          color="text.secondary"
          sx={{
            display:
              "block",
            mt:
              0.15,
          }}
        >
          {ticket.taskStatus ??
            "Task ainda não sincronizada"}
        </Typography>
      </Box>
    );
  }

  return (
    <Typography
      variant="caption"
      color="text.secondary"
    >
      —
    </Typography>
  );
}

/* =========================================================
   STATUS
========================================================= */

function SolutionCountdown({ ticket, now }: { ticket: Ticket; now: number }) {
  if (ticket.slaPaused) return <Typography component="div" variant="caption">SLA pausado</Typography>;
  const due = solutionDeadline(ticket);
  if (!due) return null;
  return <Typography component="div" variant="caption"
    title={(ticket.slaSolutionDueDate ? "SLA de solução" : "Vencimento do ticket") + " · tempo corrido · " + formatDate(due)}
    color={Date.parse(due) < now ? "error.main" : "text.secondary"}>
    {deadlineLabel(due, now)}
  </Typography>;
}

function StatusChip({ status, baseStatus }: { status: string; baseStatus: string | null }) {
  const state = normalize(baseStatus);
  const color = state === "stopped" ? "warning" : ["resolved", "closed"].includes(state)
    ? "success" : ["canceled", "cancelled"].includes(state) ? "default" : "info";
  return <Chip size="small" label={status} variant="outlined" color={color} />;
}

function UrgencyChip({ urgency }: { urgency: string | null }) {
  if (!urgency) return <Typography variant="caption" color="text.secondary">—</Typography>;
  const level = normalize(urgency);
  const color = level === "critica" ? "error" : level === "alta" ? "warning" : "default";
  return <Chip size="small" label={urgency} color={color} variant={color === "default" ? "outlined" : "filled"} />;
}

function AttentionChip({
  ticket,
}: {
  ticket:
    Ticket;
}) {
  const info =
    getAttentionInfo(
      ticket
    );

  return (
    <Chip
      size="small"
      label={
        info.label
      }
      variant="outlined"
      sx={{
        color:
          info.textColor,

        borderColor:
          info.color,

        backgroundColor:
          info.backgroundColor,

        fontWeight:
          700,
      }}
    />
  );
}

function getAttentionInfo(
  ticket:
    Ticket
) {
  const level =
    getAttentionLevel(
      ticket
    );

  if (
    level ===
    "excluded"
  ) {
    return {
      level,
      label:
        "Fora da medição",
      color:
        semanticChartColors.neutral,
      textColor:
        "#667085",
      backgroundColor:
        "rgba(102,112,133,0.05)",
    };
  }

  if (
    level ===
    "critical"
  ) {
    return {
      level,
      label:
        "Vencido",
      color:
        semanticChartColors.overdue,
      textColor:
        semanticChartColors.overdue,
      backgroundColor:
        "rgba(229,57,53,0.06)",
    };
  }

  if (
    level ===
    "high"
  ) {
    return {
      level,
      label:
        "Crítico",
      color:
        "#F97316",
      textColor:
        "#C25100",
      backgroundColor:
        "rgba(249,115,22,0.06)",
    };
  }

  if (
    level ===
    "attention"
  ) {
    return {
      level,
      label:
        "Atenção",
      color:
        semanticChartColors.attention,
      textColor:
        "#9A6500",
      backgroundColor:
        "rgba(245,179,1,0.06)",
    };
  }

  return {
    level,
    label:
      "Normal",
    color:
      aliareColors.green,
    textColor:
      aliareColors.greenDark,
    backgroundColor:
      "rgba(24,199,122,0.05)",
  };
}

// A fila usa a mesma regra central aplicada na tela Desempenho.
// Limiar oficial: NORMAL = Normal; ATTENTION = Atenção (40% restante);
// CRITICAL = Crítico; OVERDUE = Vencido.
function getAttentionLevel(
  ticket:
    Ticket
):
  AttentionLevel {
  if (
    !isOfficialMeasuredCategory(
      ticket
    )
  ) {
    return "excluded";
  }

  if (
    !isOpen(
      ticket
    )
  ) {
    return "normal";
  }

  const result =
    getOfficialServiceLevel(
      ticket
    );

  if (
    !result.applicable
  ) {
    return "excluded";
  }

  const levels:
    DeadlineLevel[] = [
      result.resolution.level,
    ];

  if (
    !result.firstResponse
      .completed
  ) {
    levels.push(
      result.firstResponse.level
    );
  }

  if (
    levels.includes(
      "OVERDUE"
    )
  ) {
    return "critical";
  }

  if (
    levels.includes(
      "CRITICAL"
    )
  ) {
    return "high";
  }

  if (
    levels.includes(
      "ATTENTION"
    )
  ) {
    return "attention";
  }

  return "normal";
}

/* =========================================================
   DRAWER
========================================================= */


function SectionTitle({
  children,
}: {
  children:
    string;
}) {
  return (
    <Typography
      variant="subtitle2"
      sx={{
        mb:
          1.3,

        fontWeight:
          800,

        letterSpacing:
          "-0.01em",
      }}
    >
      {children}
    </Typography>
  );
}

function DeadlineStatusRow({
  label,
  status,
}: {
  label:
    string;

  status: {
    label:
      string;
    color:
      string;
    detail:
      string;
  };
}) {
  return (
    <Box
      sx={{
        p:
          1.25,

        border:
          "1px solid",

        borderColor:
          "divider",

        borderRadius:
          1.5,

        backgroundColor:
          "action.hover",
      }}
    >
      <Stack
        direction="row"
        sx={{
          justifyContent:
            "space-between",

          alignItems:
            "center",

          gap:
            1.5,
        }}
      >
        <Box
          sx={{
            minWidth:
              0,
          }}
        >
          <Typography
            variant="body2"
            sx={{
              fontWeight:
                700,
            }}
          >
            {label}
          </Typography>

          <Typography
            variant="caption"
            color="text.secondary"
          >
            {
              status.detail
            }
          </Typography>
        </Box>

        <Chip
          size="small"
          label={
            status.label
          }
          variant="outlined"
          sx={{
            flexShrink:
              0,

            color:
              status.color,

            borderColor:
              status.color,

            fontWeight:
              700,
          }}
        />
      </Stack>
    </Box>
  );
}

function TicketField({
  label,
  value,
}: {
  label:
    string;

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
        sx={{
          display:
            "block",

          mb:
            0.2,
        }}
      >
        {label}
      </Typography>

      <Typography
        variant="body2"
        sx={{
          fontWeight:
            650,

          wordBreak:
            "break-word",
        }}
      >
        {value ??
          "—"}
      </Typography>
    </Box>
  );
}

/* =========================================================
   PRAZOS
========================================================= */

function getFirstResponseDeadlineStatus(
  ticket:
    Ticket
) {
  if (
    !isOfficialMeasuredCategory(
      ticket
    )
  ) {
    return notMeasuredDeadlineStatus();
  }

  const result =
    getOfficialServiceLevel(
      ticket
    );

  if (
    !result.applicable
  ) {
    return notMeasuredDeadlineStatus();
  }

  const deadline =
    result.firstResponse;

  if (
    deadline.completed
  ) {
    const within =
      deadline.targetMinutes !==
        null &&
      deadline.consumedMinutes <=
        deadline.targetMinutes;

    return {
      label:
        within
          ? "Dentro do prazo"
          : "Fora do prazo",

      color:
        within
          ? aliareColors.greenDark
          : semanticChartColors.overdue,

      detail:
        `${formatServiceMinutes(
          deadline.consumedMinutes
        )} consumido(s) de ${formatServiceMinutes(
          deadline.targetMinutes
        )} · resposta em ${formatDate(
          ticket.firstResponseDate
        )}`,
    };
  }

  return {
    label:
      deadlineLevelLabel(
        deadline.level
      ),

    color:
      deadlineLevelColor(
        deadline.level
      ),

    detail:
      `${formatServiceMinutes(
        deadline.consumedMinutes
      )} consumido(s) de ${formatServiceMinutes(
        deadline.targetMinutes
      )} · restante ${formatServiceMinutes(
        deadline.remainingMinutes
      )}`,
  };
}

function getResolutionDeadlineStatus(
  ticket:
    Ticket
) {
  if (
    !isOfficialMeasuredCategory(
      ticket
    )
  ) {
    return notMeasuredDeadlineStatus();
  }

  const result =
    getOfficialServiceLevel(
      ticket
    );

  if (
    !result.applicable
  ) {
    return notMeasuredDeadlineStatus();
  }

  const deadline =
    result.resolution;

  if (
    deadline.completed
  ) {
    const within =
      deadline.targetMinutes !==
        null &&
      deadline.consumedMinutes <=
        deadline.targetMinutes;

    return {
      label:
        within
          ? "Dentro do prazo"
          : "Fora do prazo",

      color:
        within
          ? aliareColors.greenDark
          : semanticChartColors.overdue,

      detail:
        `${formatServiceMinutes(
          deadline.consumedMinutes
        )} consumido(s) de ${formatServiceMinutes(
          deadline.targetMinutes
        )} · conclusão em ${formatDate(
          ticket.resolvedDate ??
            ticket.closedDate
        )}`,
    };
  }

  return {
    label:
      deadlineLevelLabel(
        deadline.level
      ),

    color:
      deadlineLevelColor(
        deadline.level
      ),

    detail:
      `${formatServiceMinutes(
        deadline.consumedMinutes
      )} consumido(s) de ${formatServiceMinutes(
        deadline.targetMinutes
      )} · restante ${formatServiceMinutes(
        deadline.remainingMinutes
      )}`,
  };
}

function notMeasuredDeadlineStatus() {
  return {
    label:
      "Fora da medição",

    color:
      "#667085",

    detail:
      "Categoria sem medição de prazo nesta regra.",
  };
}

function deadlineLevelLabel(
  level:
    DeadlineLevel
) {
  if (
    level ===
    "OVERDUE"
  ) {
    return "Vencido";
  }

  if (
    level ===
    "CRITICAL"
  ) {
    return "Crítico";
  }

  if (
    level ===
    "ATTENTION"
  ) {
    return "Atenção";
  }

  if (
    level ===
    "NOT_APPLICABLE"
  ) {
    return "Fora da medição";
  }

  return "Dentro do prazo";
}

function deadlineLevelColor(
  level:
    DeadlineLevel
) {
  if (
    level ===
    "OVERDUE"
  ) {
    return semanticChartColors.overdue;
  }

  if (
    level ===
    "CRITICAL"
  ) {
    return "#F97316";
  }

  if (
    level ===
    "ATTENTION"
  ) {
    return semanticChartColors.attention;
  }

  if (
    level ===
    "NOT_APPLICABLE"
  ) {
    return "#667085";
  }

  return aliareColors.greenDark;
}

/* =========================================================
   ORDENAÇÃO
========================================================= */

function compareTickets(
  a:
    Ticket,
  b:
    Ticket,
  mode:
    SortMode
) {
  if (
    mode ===
    "newest"
  ) {
    return (
      new Date(
        b.createdDate
      ).getTime() -
      new Date(
        a.createdDate
      ).getTime()
    );
  }

  if (
    mode ===
    "oldest"
  ) {
    return (
      new Date(
        a.createdDate
      ).getTime() -
      new Date(
        b.createdDate
      ).getTime()
    );
  }

  if (
    mode ===
    "urgency"
  ) {
    return (
      urgencyWeight(
        b.urgency
      ) -
      urgencyWeight(
        a.urgency
      )
    );
  }

  if (
    mode ===
    "stopped"
  ) {
    return (
      (
        b.stoppedMinutes ??
        0
      ) -
      (
        a.stoppedMinutes ??
        0
      )
    );
  }

  if (
    mode ===
    "deadline"
  ) {
    return (
      deadlineTimestamp(
        a
      ) -
      deadlineTimestamp(
        b
      )
    );
  }

  const attentionDifference =
    attentionWeight(
      getAttentionLevel(
        b
      )
    ) -
    attentionWeight(
      getAttentionLevel(
        a
      )
    );

  if (
    attentionDifference !==
    0
  ) {
    return attentionDifference;
  }

  const urgencyDifference =
    urgencyWeight(
      b.urgency
    ) -
    urgencyWeight(
      a.urgency
    );

  if (
    urgencyDifference !==
    0
  ) {
    return urgencyDifference;
  }

  return (
    getTicketAgeHours(
      b
    ) -
    getTicketAgeHours(
      a
    )
  );
}

function attentionWeight(
  level:
    AttentionLevel
) {
  if (
    level ===
    "critical"
  ) {
    return 4;
  }

  if (
    level ===
    "high"
  ) {
    return 3;
  }

  if (
    level ===
    "attention"
  ) {
    return 2;
  }

  if (
    level ===
    "excluded"
  ) {
    return 0;
  }

  return 1;
}

function urgencyWeight(
  urgency:
    string | null
) {
  const value =
    normalize(
      urgency
    );

  if (
    value ===
    "critica"
  ) {
    return 4;
  }

  if (
    value ===
    "alta"
  ) {
    return 3;
  }

  if (
    value ===
      "media" ||
    value ===
      "média"
  ) {
    return 2;
  }

  return 1;
}

function deadlineTimestamp(
  ticket:
    Ticket
) {
  if (
    !isOfficialMeasuredCategory(
      ticket
    ) ||
    !isOpen(
      ticket
    )
  ) {
    return Number.MAX_SAFE_INTEGER;
  }

  const result =
    getOfficialServiceLevel(
      ticket
    );

  if (
    !result.applicable
  ) {
    return Number.MAX_SAFE_INTEGER;
  }

  const remaining:
    number[] = [
      result.resolution
        .remainingMinutes ??
        Number.MAX_SAFE_INTEGER,
    ];

  if (
    !result.firstResponse
      .completed
  ) {
    remaining.push(
      result.firstResponse
        .remainingMinutes ??
        Number.MAX_SAFE_INTEGER
    );
  }

  /*
   * Quanto menor (inclusive negativo), maior a urgência
   * para a ordenação "Próximos do vencimento".
   */
  return Math.min(
    ...remaining
  );
}

/* =========================================================
   REGRA OFICIAL DE PRAZO
========================================================= */

function getOfficialServiceLevel(
  ticket:
    Ticket
):
  ServiceLevelResult {
  return calculateServiceLevel({
    urgency:
      ticket.urgency,

    category:
      ticket.category,

    cause:
      ticket.cause,

    subject:
      ticket.subject,

    createdDate:
      ticket.createdDate,
    dueDate: ticket.dueDate,
    baseStatus: ticket.baseStatus,

    firstResponseDate:
      ticket.firstResponseDate,

    firstResponseDueDate:
      ticket.firstResponseDueDate,

    resolvedDate:
      ticket.resolvedDate,

    closedDate:
      ticket.closedDate,

    stoppedMinutes:
      ticket.stoppedMinutes,

    /*
     * Temporário: ainda não temos o perfil VIP/Padrão
     * persistido no Ticket.
     */
    profile:
      "STANDARD",
  });
}

function isOfficialMeasuredCategory(
  ticket:
    Ticket
) {
  const result =
    getOfficialServiceLevel(
      ticket
    );

  if (
    !result.applicable
  ) {
    return false;
  }

  const classification =
    normalize(
      [
        ticket.category,
        ticket.cause,
      ]
        .filter(
          Boolean
        )
        .join(
          " "
        )
    );

  return (
    classification.includes(
      "duvida"
    ) ||
    classification.includes(
      "problema"
    ) ||
    classification.includes(
      "contorno"
    ) ||
    classification.includes(
      "bug"
    )
  );
}

function getOfficialRuleLabel(
  ticket:
    Ticket
) {
  if (
    !isOfficialMeasuredCategory(
      ticket
    )
  ) {
    return "Fora da medição";
  }

  const result =
    getOfficialServiceLevel(
      ticket
    );

  return result.kind ===
    "BUG"
    ? "Bug · Suporte + Fábrica"
    : "Dúvida / Problema / Contorno";
}

function getOfficialTargetLabel(
  ticket:
    Ticket,

  target:
    | "firstResponse"
    | "resolution"
) {
  if (
    !isOfficialMeasuredCategory(
      ticket
    )
  ) {
    return "—";
  }

  const result =
    getOfficialServiceLevel(
      ticket
    );

  return formatServiceMinutes(
    target ===
      "firstResponse"
      ? result.firstResponse
          .targetMinutes
      : result.resolution
          .targetMinutes
  );
}

/* =========================================================
   UTILITÁRIOS
========================================================= */

function getQuickFilterLabel(
  quickFilter:
    Exclude<
      QuickFilter,
      null
    >
) {
  if (
    quickFilter ===
    "all"
  ) {
    return "Todos do período";
  }

  if (
    quickFilter ===
    "open"
  ) {
    return "Abertos";
  }

  if (
    quickFilter ===
    "stopped"
  ) {
    return "Parados";
  }

  if (
    quickFilter ===
    "attention"
  ) {
    return "Alta atenção";
  }

  return "Sem responsável";
}

function isOpen(
  ticket:
    Ticket
) {
  return isOperationallyOpen(ticket);
}

function uniqueValues(
  tickets:
    Ticket[],

  field:
    | "status"
    | "urgency"
    | "category"
    | "owner"
    | "client"
    | "ownerTeam"
    | "team"
    | "service"
    | "businessArea"
    | "serviceFirstLevel"
    | "serviceThirdLevel"
) {
  return Array.from(
    new Set(
      tickets
        .map(
          (ticket) =>
            ticket[
              field
            ]
        )
        .filter(
          (
            value
          ): value is string =>
            typeof value ===
              "string" &&
            value.trim() !==
              ""
        )
    )
  ).sort(
    (
      a,
      b
    ) =>
      a.localeCompare(
        b,
        "pt-BR"
      )
  );
}

function normalize(
  value:
    | string
    | null
    | undefined
) {
  if (
    !value
  ) {
    return "";
  }

  return value
    .normalize(
      "NFD"
    )
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .trim()
    .toLowerCase();
}

function startOfDay(
  date:
    Date
) {
  const result =
    new Date(
      date
    );

  result.setHours(
    0,
    0,
    0,
    0
  );

  return result;
}

function endOfDay(
  date:
    Date
) {
  const result =
    new Date(
      date
    );

  result.setHours(
    23,
    59,
    59,
    999
  );

  return result;
}

function getTicketAgeHours(
  ticket:
    Ticket
) {
  const created =
    new Date(
      ticket.createdDate
    );

  const end =
    ticket.closedDate
      ? new Date(
          ticket.closedDate
        )
      : ticket.resolvedDate
      ? new Date(
          ticket.resolvedDate
        )
      : new Date();

  return Math.max(
    0,
    Math.floor(
      (
        end.getTime() -
        created.getTime()
      ) /
        (
          1000 *
          60 *
          60
        )
    )
  );
}

function getTicketAge(
  ticket:
    Ticket
) {
  if (
    ticket.baseStatus ===
      "Closed" &&
    ticket.closedDate
  ) {
    return "Fechado";
  }

  if (
    ticket.baseStatus ===
      "Resolved" &&
    ticket.resolvedDate
  ) {
    return "Resolvido";
  }

  const hours =
    getTicketAgeHours(
      ticket
    );

  if (
    hours <
    24
  ) {
    return `${hours}h`;
  }

  const days =
    Math.floor(
      hours /
        24
    );

  const remainingHours =
    hours %
    24;

  return `${days}d ${remainingHours}h`;
}

function formatDate(
  date:
    string | null
) {
  if (
    !date
  ) {
    return "—";
  }

  const value =
    new Date(
      date
    );

  if (
    Number.isNaN(
      value.getTime()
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
  ).format(
    value
  );
}

function formatMinutes(
  minutes:
    number | null
) {
  if (
    minutes ===
      null ||
    minutes ===
      undefined
  ) {
    return "—";
  }

  if (
    minutes <
    60
  ) {
    return `${minutes} min`;
  }

  const hours =
    Math.floor(
      minutes /
        60
    );

  const remainingMinutes =
    minutes %
    60;

  if (
    hours <
    24
  ) {
    return `${hours}h ${remainingMinutes}min`;
  }

  const days =
    Math.floor(
      hours /
        24
    );

  const remainingHours =
    hours %
    24;

  return `${days}d ${remainingHours}h ${remainingMinutes}min`;
}

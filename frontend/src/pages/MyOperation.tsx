import { HubCardHeader } from "../components/HubCardHeader";
import { portfolioLabels, portfolioPath, type Portfolio } from "../utils/portfolio";
import { inQueue } from "../utils/workspaceTools";
import { DetailDrawer } from "../components/DetailDrawer";
import { KpiGrid } from "../components/KpiGrid";
import { Alert, Autocomplete, Box, Button, Card, CardContent, Chip, CircularProgress, FormControl, InputLabel, MenuItem, Select, Stack, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from "@mui/material";
import { BookmarkAddOutlined, DeleteOutlined, DragIndicatorOutlined, FilterAltOutlined, InfoOutlined, OpenInNewOutlined, ScheduleOutlined, SearchOutlined, ViewColumnOutlined, ViewListOutlined, ShareOutlined } from "@mui/icons-material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, getApiErrorMessage } from "../services/api";
import { subscribeTicketSnapshotRefresh } from "../services/ticketSnapshot";
import { aliareColors } from "../theme/theme";
import { PageHeader } from "../components/PageHeader";
import { AsyncState } from "../components/AsyncState";
import { ContentState } from "../components/ContentState";
import { useFilters } from "../context/FiltersContext";
import { KpiCard } from "../components/KpiCard";
import { DetailFieldGrid, DetailSection } from "../components/DetailPanel";

type Ticket = { baseStatus: string | null; urgency: string | null; dueDate: string | null; id: number; movideskId: number; subject: string; status: string; client: string | null; taskNumber: number | null; updatedAt: string };
type WorkItem = { deliveryScope?:string|null; id: number; workItemType: string; title: string; state: string; client: string | null; participantClients?: string | string[] | null; assignedToName: string | null; prioritized: boolean | null; blockedProcess: boolean | null; registeredVersion: string | null; deliveredVersion: string | null; movideskTicket: number | null; participantMovideskTickets?: string | number[] | null; azureChangedAt: string | null };
type VersionGroup = { channel: string; version: string; tasks: Array<Pick<WorkItem, "id" | "workItemType" | "title" | "state" | "deliveredVersion">> };
type Data = { summary: { tickets: number; openWorkItems: number; concludedRecently: number; prioritized: number; blocked: number }; tickets: Ticket[]; workItems: WorkItem[]; latestVersions: VersionGroup[]; filters: { clients: string[]; types: string[]; analysts: string[]; teams: Array<{ name: string; members: string[] }> } };
type TicketDetail = { ticket: Ticket & Record<string, unknown>; relatedWorkItems: WorkItem[] };
type KnowledgeItem = { id?: number | null; title: string; path?: string; excerpt: string; webUrl: string | null; score?: number; source?: "azure-wiki" | "sharepoint" | "bpmn" };
type Unified = { key: string; source: "MOVIDESK" | "AZURE"; id: number; title: string; status: string; client: string | null; type: string; updatedAt: string | null; ticket?: Ticket; workItem?: WorkItem };
type SourceView = "tickets" | "tasks" | "both";
type SortMode = "priority" | "recent" | "oldest";
type SavedView = { id: string; name: string; client: string; type: string; search: string; metric: string; sourceView: SourceView; view: "kanban" | "list"; sort: SortMode };

const metrics = [
  ["tickets", "Meus atendimentos", "Atendimentos Movidesk sob sua responsabilidade.", "tickets"],
  ["open", "Tarefas abertas", "Correções, Evoluções e Apoios abertos por você ou atribuídos a você.", "openWorkItems"],
  ["concluded", "Concluídas em 30 dias", "Tarefas relacionadas concluídas nos últimos 30 dias.", "concludedRecently"],
  ["prioritized", "Priorizadas", "Tarefas abertas marcadas como prioridade no Azure.", "prioritized"],
  ["blocked", "Bloqueadas", "Tarefas abertas com bloqueio de processo.", "blocked"],
] as const;
const lanes = ["Aguardando atendimento", "Em andamento", "Pausado", "Aguardando retorno", "Interno", "Concluídos/Fechados"];
const INITIAL_LANE_LIMIT = 6;
const LANE_INCREMENT = 12;
const laneColors: Record<string, string> = {
  "Aguardando atendimento": "#2878c8",
  "Em andamento": "#0f9f6e",
  "Pausado": "#e7a500",
  "Aguardando retorno": "#8b5cf6",
  "Interno": "#64748b",
  "Concluídos/Fechados": "#15805d",
};
const SHAREPOINT_SITE = "https://siagri365.sharepoint.com/sites/cooperativas-agroindustrias-simer";

export function MyOperation({ portfolio = "production" }: { portfolio?: Portfolio }) {
  const navigate = useNavigate();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { clients: sharedClients, setClients: setSharedClients, analysts: sharedAnalysts, setAnalysts: setSharedAnalysts } = useFilters();
  const client = sharedClients[0] ?? "";
  const analyst = sharedAnalysts[0] ?? "";
  const setClient = (value: string) => setSharedClients(value ? [value] : []);
  const setAnalyst = (value: string) => setSharedAnalysts(value ? [value] : []);
  const [team, setTeam] = useState("");
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");
  const [metric, setMetric] = useState("");
  const [view, setView] = useState<"kanban" | "list">("kanban");
  const [sourceView, setSourceView] = useState<SourceView>("tickets");
  const [selected, setSelected] = useState<Unified | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [dragged, setDragged] = useState<Ticket | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [knowledgeQuery, setKnowledgeQuery] = useState("");
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const [visibleByLane, setVisibleByLane] = useState<Record<string, number>>({});
  const [sort, setSort] = useState<SortMode>("priority");
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => {
    try { return JSON.parse(localStorage.getItem("my-operation-saved-views") || "[]"); } catch { return []; }
  });

  const requestRef = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      setLoading(true); setError("");
      const response = await api.get<Data>("/workspace/my-operation", { signal: controller.signal, params: { portfolio, client: client || undefined, analyst: analyst || undefined, team: team || undefined, type: type || undefined, search: search || undefined } });
      if (!controller.signal.aborted) setData(response.data);
    } catch { if (!controller.signal.aborted) setError("Não foi possível atualizar sua operação. Os dados anteriores foram preservados."); } finally { if (!controller.signal.aborted) setLoading(false); if (requestRef.current === controller) requestRef.current = null; }
  }, [portfolio, client, analyst, team, type, search]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), search ? 550 : 180); return () => { window.clearTimeout(timer); requestRef.current?.abort(); }; }, [load, search]);

  useEffect(() => subscribeTicketSnapshotRefresh(() => {
    if (!requestRef.current || requestRef.current.signal.aborted) void load();
  }), [load]);

  const items = useMemo<Unified[]>(() => {
    if (!data) return [];
    const tickets = data.tickets.map<Unified>((item) => ({ key: `ticket-${item.id}`, source: "MOVIDESK", id: item.movideskId, title: item.subject, status: item.status, client: item.client, type: "Atendimento", updatedAt: item.updatedAt, ticket: item }));
    const tasks = data.workItems.map<Unified>((item) => ({ key: `azure-${item.id}`, source: "AZURE", id: item.id, title: item.title, status: item.state, client: item.client, type: item.workItemType, updatedAt: item.azureChangedAt, workItem: item }));
    const sourceItems = sourceView === "tickets" ? tickets : sourceView === "tasks" ? tasks : [...tickets, ...tasks];
    return sourceItems.filter((item) => {
      if (metric === "today") return item.ticket
        ? inQueue({ ...item.ticket, isWithSimer: true }, "criticos", Date.now()) || inQueue({ ...item.ticket, isWithSimer: true }, "prazo", Date.now())
        : Boolean(item.workItem?.blockedProcess && lane(item.status) !== "Concluídos/Fechados");
      if (metric === "tickets") return item.source === "MOVIDESK";
      if (metric === "open") return item.source === "AZURE" && lane(item.status) !== "Concluídos/Fechados";
      if (metric === "concluded") return item.source === "AZURE" && lane(item.status) === "Concluídos/Fechados";
      if (metric === "prioritized") return Boolean(item.workItem?.prioritized);
      if (metric === "blocked") return Boolean(item.workItem?.blockedProcess);
      if (metric === "attention") return Boolean(item.workItem?.blockedProcess)
        || Boolean(item.workItem?.prioritized)
        || (item.updatedAt ? Date.now() - new Date(item.updatedAt).getTime() >= 3 * 86_400_000 : false);
      return true;
    }).sort((a, b) => sort === "recent"
      ? new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime()
      : sort === "oldest"
        ? new Date(a.updatedAt ?? 0).getTime() - new Date(b.updatedAt ?? 0).getTime()
        : operationPriority(a, b));
  }, [data, metric, sourceView, sort]);

  const focusItems = useMemo(() => items.filter((item) =>
    Boolean(item.workItem?.blockedProcess)
    || Boolean(item.workItem?.prioritized)
    || (item.updatedAt ? Date.now() - new Date(item.updatedAt).getTime() >= 3 * 86_400_000 : false),
  ).length, [items]);

  function saveCurrentView() {
    const name = window.prompt("Nome da visão:", client || type || metric || "Minha visão");
    if (!name?.trim()) return;
    const saved: SavedView = {
      id: String(Date.now()), name: name.trim(), client, type, search, metric, sourceView, view, sort,
    };
    const next = [saved, ...savedViews].slice(0, 8);
    setSavedViews(next);
    localStorage.setItem("my-operation-saved-views", JSON.stringify(next));
  }

  function applySavedView(saved: SavedView) {
    setClient(saved.client); setType(saved.type); setSearch(saved.search); setMetric(saved.metric);
    setSourceView(saved.sourceView); setView(saved.view); setSort(saved.sort);
  }

  function deleteSavedView(id: string) {
    const next = savedViews.filter((item) => item.id !== id);
    setSavedViews(next);
    localStorage.setItem("my-operation-saved-views", JSON.stringify(next));
  }

  const searchKnowledge = async (query: string) => {
    const normalized = query.trim();
    setKnowledgeQuery(normalized);
    if (normalized.length < 3) { setKnowledge([]); return; }
    try {
      setKnowledgeLoading(true);
      const response = await api.get<{ items: KnowledgeItem[] }>("/knowledge/search", { params: { q: normalized } });
      setKnowledge(response.data.items);
    } catch { setKnowledge([]); } finally { setKnowledgeLoading(false); }
  };

  const openItem = async (item: Unified) => {
    if (item.ticket) {
      navigate(portfolioPath(`/operacao/tickets?movidesk=${item.id}`, portfolio));
      return;
    }
    setSelected(item); setDetail(null);
    setKnowledge([]);
    void searchKnowledge(item.title);
  };

  const changeStatus = async (targetLane: string) => {
    if (!dragged || savingStatus || lane(dragged.status) === targetLane) { setDragged(null); return; }
    const status = statusForLane(targetLane);
    try {
      setSavingStatus(true); setError("");
      await api.patch(`/workspace/my-operation/tickets/${dragged.id}/status`, { status }, { params: { portfolio } });
      await load();
    } catch (requestError: unknown) {
      setError(getApiErrorMessage(requestError, "Não foi possível salvar a mudança de status."));
    } finally { setSavingStatus(false); setDragged(null); }
  };

  return <Box sx={{ pb: 4, minHeight: 0 }}>
    <PageHeader eyebrow="Operação" title="Minha Operação" description="Seus atendimentos Movidesk e tarefas Azure em uma única experiência operacional." meta={`${portfolioLabels[portfolio]} · ${items.length} registro(s) no recorte atual`} />

    <Card variant="outlined" sx={{ mt: 2 }}><CardContent><Stack direction={{ xs: "column", md: "row" }} sx={{ justifyContent: "space-between", alignItems: { md: "center" }, mb: 1.5 }}><Box><HubCardHeader compact title="Filtros da operação" subtitle="Combine o recorte e alterne entre Kanban e lista sem perder o contexto." /></Box><Chip size="small" variant="outlined" label={`${items.length} registro(s)`} /></Stack><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2,minmax(0,1fr))", xl: "repeat(3,minmax(0,1fr))" }, "& .MuiFormControl-root": { minWidth: "0 !important", width: "100%" }, "& .MuiSelect-select": { overflow: "hidden", textOverflow: "ellipsis" }, gap: 2 }}>
      <TextField size="small" label="Pesquisar ticket, tarefa ou assunto" value={search} onChange={(event) => setSearch(event.target.value)} slotProps={{ input: { startAdornment: <SearchOutlined sx={{ mr: 1, color: "text.disabled" }} /> } }} />
      <Autocomplete size="small" options={data?.filters.clients ?? []} value={client || null} onChange={(_, value) => setClient(value ?? "")} renderInput={(params) => <TextField {...params} label="Cliente" />} />
      <Autocomplete size="small" options={data?.filters.analysts ?? []} value={analyst || null} onChange={(_, value) => { setAnalyst(value ?? ""); if (value) setTeam(""); }} renderInput={(params) => <TextField {...params} label="Analista" />} />
      <FormControl size="small"><InputLabel shrink id="myoperation-select-1-label">Equipe</InputLabel><Select notched displayEmpty renderValue={(value) => value || "Minha operação"} labelId="myoperation-select-1-label" inputProps={{ id: "myoperation-select-1", "aria-labelledby": "myoperation-select-1-label" }} label="Equipe" value={team} onChange={(event) => { setTeam(event.target.value); if (event.target.value) setAnalyst(""); }}><MenuItem value="">Minha operação</MenuItem>{data?.filters.teams.map((item) => <MenuItem key={item.name} value={item.name}>{item.name}</MenuItem>)}</Select></FormControl>
      <FormControl size="small"><InputLabel id="myoperation-select-2-label">Conteúdo</InputLabel><Select labelId="myoperation-select-2-label" inputProps={{ id: "myoperation-select-2", "aria-labelledby": "myoperation-select-2-label" }} label="Conteúdo" value={sourceView} onChange={(event) => setSourceView(event.target.value as SourceView)}><MenuItem value="tickets">Atendimentos</MenuItem><MenuItem value="tasks">Tarefas</MenuItem><MenuItem value="both">Ambos</MenuItem></Select></FormControl>
      <FormControl size="small"><InputLabel shrink id="myoperation-select-3-label">Tipo de tarefa</InputLabel><Select notched displayEmpty renderValue={(value) => value || "Todas"} labelId="myoperation-select-3-label" inputProps={{ id: "myoperation-select-3", "aria-labelledby": "myoperation-select-3-label" }} label="Tipo de tarefa" value={type} onChange={(event) => setType(event.target.value)} disabled={sourceView === "tickets"}><MenuItem value="">Todas</MenuItem>{data?.filters.types.map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}</Select></FormControl>
      </Box><Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 1.25, alignItems: { sm: "center" }, justifyContent: "space-between" }}><Button size="small" onClick={() => { setClient(""); setAnalyst(""); setTeam(""); setType(""); setSearch(""); setMetric(""); setSort("priority"); }}>Limpar filtros</Button>
      <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, value) => value && setView(value)}><ToggleButton value="kanban" aria-label="Kanban"><ViewColumnOutlined /></ToggleButton><ToggleButton value="list" aria-label="Lista"><ViewListOutlined /></ToggleButton></ToggleButtonGroup></Stack>
    <Stack direction={{ xs: "column", md: "row" }} spacing={1} useFlexGap sx={{ mt: 1.5, alignItems: { md: "center" }, flexWrap: "wrap" }}>
      <FormControl size="small" sx={{ minWidth: 170 }}><InputLabel id="myoperation-select-4-label">Ordenação</InputLabel><Select labelId="myoperation-select-4-label" inputProps={{ id: "myoperation-select-4", "aria-labelledby": "myoperation-select-4-label" }} label="Ordenação" value={sort} onChange={(event) => setSort(event.target.value as SortMode)}><MenuItem value="priority">Prioridade operacional</MenuItem><MenuItem value="recent">Mais recentes</MenuItem><MenuItem value="oldest">Mais antigos</MenuItem></Select></FormControl>
      <Button size="small" variant="outlined" startIcon={<BookmarkAddOutlined />} onClick={saveCurrentView}>Salvar visão</Button>
      <Tooltip title="Críticos, vencidos, a vencer em 24 horas e tarefas bloqueadas no recorte">
        <Button size="small" variant={metric === "today" ? "contained" : "outlined"} onClick={() => {
          setSourceView("both"); setMetric(metric === "today" ? "" : "today");
        }}>O que agir hoje</Button>
      </Tooltip>
      <Chip
        icon={<FilterAltOutlined />}
        label={metric === "attention" ? `Foco ativo · ${focusItems} item(ns)` : `${focusItems} item(ns) de atenção no recorte`}
        color={metric === "attention" ? "warning" : "default"}
        variant={metric === "attention" ? "filled" : "outlined"}
        onClick={() => setMetric(metric === "attention" ? "" : "attention")}
        sx={{ cursor: "pointer" }}
      />
      {savedViews.map((saved) => <Chip key={saved.id} label={saved.name} onClick={() => applySavedView(saved)} onDelete={() => deleteSavedView(saved.id)} deleteIcon={<DeleteOutlined />} variant="outlined" />)}
    </Stack>
    </CardContent></Card>

    {error && <Alert severity="error" onClose={() => setError("")} sx={{ mt: 2 }}>{error}</Alert>}
    {savingStatus && <Alert severity="info" sx={{ mt: 2 }}>Salvando a organização do atendimento…</Alert>}
    <KpiGrid sx={{mt: 2}}>
      {metrics.map(([key, label, info, valueKey]) => <KpiCard key={key} title={label} value={data?.summary[valueKey] ?? 0} subtitle="Clique para filtrar a operação" info={info} accent={metric === key ? aliareColors.green : aliareColors.greenDark} active={metric === key} onClick={() => setMetric(metric === key ? "" : key)} />)}
    </KpiGrid>

    {loading ? <AsyncState status="loading" data={data} loading={<ContentState kind="loading" title="Carregando minha operação" minHeight={360} />}>{() => null}</AsyncState> : error && !data ? <AsyncState status="error" data={data} error={error}>{() => null}</AsyncState> : items.length === 0 ? <Card variant="outlined" sx={{mt:2,borderStyle:"dashed"}}><CardContent sx={{py:5,textAlign:"center"}}><FilterAltOutlined sx={{fontSize:34,color:"text.disabled"}}/><Typography sx={{fontWeight:850,mt:1}}>Nenhum registro neste recorte</Typography><Typography variant="body2" color="text.secondary" sx={{mt:.5}}>Revise os filtros, altere o conteúdo entre Atendimentos/Tarefas ou volte para a visão completa.</Typography><Button sx={{mt:1.5}} variant="outlined" onClick={()=>{setClient("");setAnalyst("");setTeam("");setType("");setSearch("");setMetric("");setSourceView("tickets");setSort("priority");}}>Limpar recorte</Button></CardContent></Card> : view === "kanban" ?
      <Box sx={{ mt: 2, display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))", xl: "repeat(6, minmax(0, 1fr))" }, alignItems: "stretch", gap: 1, width: "100%", minWidth: 0, pb: 2 }}>
        {lanes.map((column) => {
          const columnItems = items.filter((item) => lane(item.status) === column);
          const visibleLimit = visibleByLane[column] ?? INITIAL_LANE_LIMIT;
          const visibleItems = columnItems.slice(0, visibleLimit);
          const remaining = columnItems.length - visibleItems.length;
          return <Box key={column} onDragOver={(event) => dragged && event.preventDefault()} onDrop={() => void changeStatus(column)} sx={{ minWidth: 0, height: "clamp(520px, calc(100dvh - 300px), 760px)", display: "flex", flexDirection: "column", overflow: "hidden", background: dragged ? "linear-gradient(180deg,rgba(22,196,127,.10),rgba(22,196,127,.035))" : "linear-gradient(180deg,rgba(47,111,237,.035),rgba(16,24,40,.018))", borderRadius: 2.25, border: "1px solid", borderColor: dragged ? "success.light" : "divider", boxShadow: dragged ? "0 0 24px rgba(22,196,127,.10)" : "inset 0 1px rgba(255,255,255,.02)" }}>
            <Stack direction="row" sx={{ position: "sticky", top: 0, zIndex: 1, justifyContent: "space-between", alignItems: "center", gap: .5, px: 1, py: .85, bgcolor: "background.paper", borderTop: `3px solid ${laneColors[column]}`, borderBottom: "1px solid", borderBottomColor: "divider", minHeight: 43 }}>
              <Typography title={column} sx={{ minWidth: 0, fontWeight: 850, fontSize: ".72rem", lineHeight: 1.15, overflow: "hidden", textOverflow: "ellipsis" }}>{column}</Typography>
              <Chip size="small" label={columnItems.length} sx={{ height: 21, fontSize: ".68rem", fontWeight: 800, flexShrink: 0 }} />
            </Stack>
            <Stack spacing={.7} sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", p: .7 }}>
              {visibleItems.length ? visibleItems.map((item) => <OperationCard key={item.key} item={item} compact draggable={Boolean(item.ticket)} onDragStart={() => item.ticket && setDragged(item.ticket)} onDragEnd={() => setDragged(null)} onClick={() => void openItem(item)} />) : <Box sx={{py:3,px:1,textAlign:"center",border:"1px dashed",borderColor:"divider",borderRadius:1.5}}><Typography variant="caption" color="text.secondary">Fila vazia neste recorte</Typography></Box>}
              {remaining > 0 && <Button size="small" onClick={() => setVisibleByLane((current) => ({ ...current, [column]: visibleLimit + LANE_INCREMENT }))} sx={{ textTransform: "none", fontSize: ".7rem" }}>Mostrar mais {Math.min(remaining, LANE_INCREMENT)} de {remaining}</Button>}
            </Stack>
          </Box>;
        })}
      </Box> : <Stack spacing={1} sx={{ mt: 2 }}>{items.map((item) => <OperationCard key={item.key} item={item} draggable={false} onClick={() => void openItem(item)} />)}</Stack>}

    <Card variant="outlined" sx={{ mt: 2 }}><CardContent><Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", gap: 1 }}><Box><HubCardHeader compact title="Versões atuais para consulta" subtitle="Últimas versões LTS, LTE e RC identificadas no Azure, com suas tarefas." /></Box><Button endIcon={<OpenInNewOutlined />} onClick={() => navigate("/versoes")}>Abrir versões</Button></Stack>
      {data?.latestVersions.length ? <Box sx={{ mt: 2, display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(3,1fr)" }, gap: 1.5 }}>{data.latestVersions.map((group) => <Card key={group.channel} variant="outlined"><CardContent><Stack direction="row" sx={{ justifyContent: "space-between" }}><Chip label={group.channel} color="success" size="small" /><Typography sx={{ fontWeight: 850 }}>{group.version}</Typography></Stack><Stack spacing={.7} sx={{ mt: 1.5 }}>{group.tasks.map((task) => <Button key={task.id} onClick={() => navigate(`${route(task.workItemType)}?task=${task.id}`)} sx={{ justifyContent: "flex-start", textTransform: "none", textAlign: "left" }}>#{task.id} · {task.title}</Button>)}</Stack></CardContent></Card>)}</Box> : <Alert severity="info" sx={{ mt: 2 }}>Nenhuma versão LTS, LTE ou RC foi identificada.</Alert>}
    </CardContent></Card>

    <DetailDrawer
      open={Boolean(selected)}
      onClose={() => { setSelected(null); setDetail(null); }}
      eyebrow={`${selected?.source ?? ""} · ${selected?.type ?? ""}`}
      title={selected?.title ?? "Detalhes do registro"}
      subtitle={`#${selected?.id ?? ""}`}
    >
      <DetailSection title="Visão operacional"><DetailFieldGrid fields={selected ? Object.entries({ Estado: selected.status, "Cliente principal": detail?.ticket.client ?? selected.client, "Clientes participantes": formatList(selected.workItem?.participantClients), Contato: detail?.ticket.contact, Categoria: detail?.ticket.category, Urgência: detail?.ticket.urgency, Serviço: detail?.ticket.service, Equipe: detail?.ticket.ownerTeam, Responsável: detail?.ticket.owner ?? selected.workItem?.assignedToName, "Prazo de solução": detail?.ticket.dueDate, ...(selected.workItem?.deliveryScope?{"Previsão de entrega":selected.workItem.deliveryScope}:{}), "Versão cadastrada": selected.workItem?.registeredVersion, "Versão entregue": selected.workItem?.deliveredVersion, "Ticket principal": selected.workItem?.movideskTicket, "Tickets participantes": formatList(selected.workItem?.participantMovideskTickets), "Task relacionada": selected.ticket?.taskNumber }).map(([label, value]) => [label, String(value ?? "Não informado")]) : []} /></DetailSection>
      {detail?.relatedWorkItems.length ? <Box sx={{ mt: 3 }}><Typography sx={{ fontWeight: 850 }}>Tarefas vinculadas</Typography><Stack spacing={1} sx={{ mt: 1 }}>{detail.relatedWorkItems.map((task) => <Button key={task.id} variant="outlined" endIcon={<OpenInNewOutlined />} onClick={() => navigate(`${route(task.workItemType)}?task=${task.id}`)} sx={{ justifyContent: "space-between", textTransform: "none" }}>#{task.id} · {task.workItemType}{task.deliveryScope && " · "+task.deliveryScope}</Button>)}</Stack></Box> : null}
      <Card variant="outlined" sx={{ mt: 3 }}><CardContent>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center" }}><Box><Typography sx={{ fontWeight: 850 }}>Base de conhecimento</Typography><Typography variant="caption" color="text.secondary">Sugestões da Wiki e pesquisa contextual no SharePoint SIMER.</Typography></Box><Tooltip title="A pesquisa usa palavras do assunto do atendimento. Você pode refinar por rotina, módulo ou mensagem de erro."><InfoOutlined color="action" fontSize="small" /></Tooltip></Stack>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 1.5 }}><TextField fullWidth size="small" label="Pesquisar procedimento, rotina ou erro" value={knowledgeQuery} onChange={(event) => setKnowledgeQuery(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void searchKnowledge(knowledgeQuery)} /><Button variant="contained" onClick={() => void searchKnowledge(knowledgeQuery)}>Pesquisar</Button></Stack>
        {knowledgeLoading ? <CircularProgress size={22} sx={{ mt: 2 }} /> : knowledge.length ? <Stack spacing={1} sx={{ mt: 1.5 }}>{knowledge.map((item, index) => <Card key={`${item.id}-${item.path}-${index}`} variant="outlined"><CardContent sx={{ p: 1.4, "&:last-child": { pb: 1.4 } }}><Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}><Typography sx={{ fontWeight: 800 }}>{item.title}</Typography><Chip size="small" label={item.source === "bpmn" ? "BPMN" : item.source === "sharepoint" ? "SharePoint" : "Wiki"} /></Stack>{item.path && <Typography variant="caption" color="text.secondary">{item.path}</Typography>}<Typography variant="body2" sx={{ mt: .5 }}>{item.excerpt}</Typography>{item.webUrl && <Button size="small" component="a" href={item.webUrl} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewOutlined />} sx={{ mt: .5, px: 0 }}>Abrir conteúdo</Button>}</CardContent></Card>)}</Stack> : <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>Nenhum conteúdo correspondente foi localizado. Tente informar o nome da rotina ou módulo.</Typography>}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ mt: 1.5 }}><Button variant="outlined" component="a" href={`${SHAREPOINT_SITE}/_layouts/15/search.aspx/siteall?q=${encodeURIComponent(knowledgeQuery)}`} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewOutlined />}>Pesquisar no SharePoint</Button><Button component="a" href={SHAREPOINT_SITE} target="_blank" rel="noopener noreferrer">Abrir portal SIMER</Button></Stack>
      </CardContent></Card>
      <Stack direction="row" spacing={1} sx={{ mt: 3, flexWrap: "wrap" }}><Button variant="outlined" startIcon={<ShareOutlined />} onClick={() => {
        if (!selected) return;
        const path = selected.source === "MOVIDESK" ? `/operacao/tickets?movidesk=${selected.id}` : `${route(selected.type)}?task=${selected.id}`;
        window.dispatchEvent(new CustomEvent("techlead-hub:share-chat", { detail: { label: selected.type, recordId: selected.id, title: selected.title, client: selected.client, status: selected.status, path: portfolioPath(path, portfolio) } }));
      }}>Compartilhar no Chat</Button><Button variant="contained" onClick={() => selected && navigate(portfolioPath(selected.source === "MOVIDESK" ? `/operacao/tickets?movidesk=${selected.id}` : `${route(selected.type)}?task=${selected.id}`, portfolio))}>Abrir registro completo</Button>{selected?.workItem?.movideskTicket && <Button onClick={() => navigate(`/operacao/tickets?movidesk=${selected?.workItem?.movideskTicket}`)}>Abrir atendimento</Button>}</Stack>
    </DetailDrawer>
  </Box>;
}

function OperationCard({ item, compact = false, draggable, onDragStart, onDragEnd, onClick }: { item: Unified; compact?: boolean; draggable: boolean; onDragStart?: () => void; onDragEnd?: () => void; onClick: () => void }) {
  return <Card elevation={0} draggable={draggable} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onClick} sx={{ width: "100%", minWidth: 0, minHeight: compact ? 132 : 112, cursor: draggable ? "grab" : "pointer", border: "1px solid", borderColor: item.workItem?.blockedProcess ? "error.light" : "divider", borderLeft: `3px solid ${item.source === "MOVIDESK" ? "#1f7acb" : aliareColors.green}`, borderRadius: 1.75, bgcolor: "background.paper", transition: "transform .16s ease, box-shadow .16s ease, border-color .16s ease", "&:hover": { transform: "translateY(-2px)", boxShadow: "0 10px 24px rgba(16,24,40,.10)", borderColor: "primary.main" }, "&:active": { cursor: draggable ? "grabbing" : "pointer" } }}><CardContent sx={{ p: compact ? 1.1 : 1.25, "&:last-child": { pb: compact ? 1.1 : 1.25 } }}>
    <Stack direction="row" spacing={.4} sx={{ justifyContent: "space-between", alignItems: "center", minWidth: 0 }}><Stack direction="row" spacing={.25} sx={{ alignItems: "center", minWidth: 0 }}>{draggable && <DragIndicatorOutlined sx={{ fontSize: 14, color: "text.disabled" }} />}<Typography sx={{ fontWeight: 850, fontSize: ".7rem", flexShrink: 0 }}>#{item.id}</Typography></Stack><Chip size="small" label={item.type} sx={{ height: 19, minWidth: 0, maxWidth: "58%", fontSize: ".58rem", "& .MuiChip-label": { px: .7, overflow: "hidden", textOverflow: "ellipsis" } }} /></Stack>
    <Typography title={item.title} sx={{ mt: .55, fontSize: compact ? ".72rem" : ".78rem", lineHeight: 1.3, fontWeight: 750, display: "-webkit-box", WebkitLineClamp: compact ? 3 : 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" }}>{item.title}</Typography>
    {item.workItem?.deliveryScope && <Typography variant="caption" color="info.main" sx={{display:"block",fontWeight:700}}>Previsão · {item.workItem.deliveryScope}</Typography>}
    <Typography title={item.client ?? "Cliente não informado"} variant="caption" color="text.secondary" sx={{ display: "block", mt: .55, fontSize: ".62rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.client ?? "Cliente não informado"}</Typography>
    <Stack direction="row" spacing={.35} sx={{ mt: .55, alignItems: "center", flexWrap: "wrap", rowGap: .35 }}>
      {item.updatedAt && <Chip size="small" icon={<ScheduleOutlined />} label={relativeDate(item.updatedAt)} variant="outlined" sx={{ height: 19, fontSize: ".57rem", "& .MuiChip-icon": { fontSize: 12 }, "& .MuiChip-label": { px: .55 } }} />}
      {!compact && <Chip size="small" label={item.status || "Status não informado"} color={statusColor(item.status)} variant="outlined" sx={{ height: 21, fontSize: ".64rem", fontWeight: 750, "& .MuiChip-label": { px: .7 } }} />}
      {item.ticket?.taskNumber && <Chip size="small" label={`Task #${item.ticket.taskNumber}`} color="info" variant="outlined" sx={{ height: 19, fontSize: ".57rem", "& .MuiChip-label": { px: .55 } }} />}
      {item.workItem?.prioritized && <Chip size="small" color="warning" label="Prioridade" sx={{ height: 19, fontSize: ".57rem", "& .MuiChip-label": { px: .55 } }} />}
      {item.workItem?.blockedProcess && <Chip size="small" color="error" label="Bloqueio" sx={{ height: 19, fontSize: ".57rem", "& .MuiChip-label": { px: .55 } }} />}
    </Stack>
  </CardContent></Card>;
}
function operationPriority(a: Unified, b: Unified) { const weight = (item: Unified) => (item.workItem?.blockedProcess ? 4 : 0) + (item.workItem?.prioritized ? 2 : 0); const difference = weight(b) - weight(a); if (difference) return difference; return new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime(); }
function relativeDate(value: string) { const timestamp = new Date(value).getTime(); if (!Number.isFinite(timestamp)) return "Atualização recente"; const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000)); if (days === 0) return "Hoje"; if (days === 1) return "Ontem"; return `${days}d atrás`; }
function statusColor(status: string): "default" | "info" | "warning" | "success" | "secondary" { const currentLane = lane(status); if (currentLane === "Concluídos/Fechados") return "success"; if (currentLane === "Pausado" || currentLane === "Aguardando retorno") return "warning"; if (currentLane === "Em andamento") return "info"; if (currentLane === "Interno") return "secondary"; return "default"; }
function lane(status: string) {
  const value = status.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  if (/(conclu|closed|done|resolv|fech|cancel)/.test(value)) return "Concluídos/Fechados";
  if (/aguardando.*retorno.*cliente|retorno.*cliente/.test(value)) return "Aguardando retorno";
  if (/aguardando.*desenvolv|aguardando|intern|desenvolv|qualifica/.test(value)) return "Interno";
  if (/(andamento|active|doing|progress)/.test(value)) return "Em andamento";
  if (/(^|\b)(pausad|atribu|assigned|novo|new)(\b|$)/.test(value)) return "Aguardando atendimento";
  if (/(paus|suspens)/.test(value)) return "Pausado";
  return "Interno";
}
function statusForLane(targetLane: string) { if (targetLane === "Concluídos/Fechados") return "Fechado"; if (targetLane === "Aguardando atendimento") return "Atribuído"; return targetLane; }
function route(type: string) { const value = type.toLocaleLowerCase("pt-BR"); return value.includes("apoio") ? "/apoios" : value.includes("evolu") ? "/evolucoes" : "/correcoes"; }
function formatList(value: string | string[] | number[] | null | undefined) { if (Array.isArray(value)) return value.join(", ") || "Não informado"; return value?.replace(/^,|,$/g, "").replace(/\r?\n/g, ", ") || "Não informado"; }

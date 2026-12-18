import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { Alert, Box, Button, Chip, CircularProgress, LinearProgress, MenuItem, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import { BarChartRounded, DownloadOutlined, FolderOpenRounded, GroupsOutlined, QueryStatsRounded, WarningAmberRounded } from "@mui/icons-material";
import { KpiCard } from "../../components/KpiCard";
import { KpiGrid } from "../../components/KpiGrid";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { SectionInfo } from "../../components/SectionInfo";
import { aliareColors as colors } from "../../theme/theme";
import { ImplementationHeader } from "./ImplementationHeader";
import { api, getApiErrorMessage } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { ProjectMonitor, SourceHealth } from "./ProjectMonitor";
import { monitor, type Monitoring } from "./monitoring";
import { ResultCharts } from "./ResultCharts";
import { GoLiveDialog } from "./GoLiveDialog";
import { ProjectEditor } from "./ProjectEditor";
import { GridTable, RecordDrawer, TaskProgress, TitleCell } from "./Records";
import { categoryMatrix, categoryOf, statusOf, includesPerson, mondayCsv, projectOptions, csv, formatDate, groups, months, matchesRecord, taskFilters, taskLinkRows, results, scopes, selectPortfolio, short, type Data, type Filter, type Project, type Task, type Ticket } from "./portfolio";

const adjustmentTab = 6;
const tabs = [[0, "Visão geral"], [7, "Plano de ação"], [8, "Entregas"], [1, "Atendimentos"], [adjustmentTab, "Adequações e melhorias"],
  [2, "Consultores"], [3, "Tasks"], [4, "Riscos e qualidade"], [5, "Resultados"], [9, "Estabilização"]] as const;
const metrics = { gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))",
  "@container (min-width: 480px)": { gridTemplateColumns: "repeat(2,minmax(0,1fr))" },
  "@container (min-width: 930px)": { gridTemplateColumns: "repeat(4,minmax(0,1fr))" } };
const row = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1 } as const;

export default function Implementation() {
  const { user } = useAuth();
  const location = useLocation();
  const [data, setData] = useState<Data>();
  const [loadedKey, setLoadedKey] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const [res, monitoring] = await Promise.all([
        api.get<Data>("/implementation", { signal }),
        api.get<Monitoring>("/implementation/monitoring",{ signal }).catch(()=>null),
      ]);
      if (!signal?.aborted) { setData({...res.data, monitoring: monitoring?.data}); setLoadedKey(location.key); }
    } catch (e) {
      if (!signal?.aborted) {
        setData(undefined);
        setError(getApiErrorMessage(e, "Não foi possível carregar os projetos."));
      }
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [location.key]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, location.key]);
  if (!user) return null;
  if (error) return <Alert severity="error" action={<Button onClick={() => void load()}>Tentar novamente</Button>}>{error}</Alert>;
  if (!data || loadedKey !== location.key) return <CircularProgress aria-label="Carregando projetos" />;
  return <Workspace key={user.id} data={data} busy={loading} refresh={() => void load()} user={user.id}
    admin={user.role === "ADMIN"} canEdit={user.role === "ADMIN" || !!user.permissions?.includes("implementation-lead")} />;
}

function Workspace({ data, busy, refresh, user, admin, canEdit }: {
  data: Data; busy: boolean; refresh: () => void; user: number; admin: boolean; canEdit: boolean;
}) {
  const initial = { client: "", person: 0, scope: scopes[0], phase: "implementation", from: data.today.slice(0, 8) + "01", to: data.today };
  const [filters, setFilters] = useState<Filter>(initial);
  const [tab, setTab] = useState(0);
  const [group, setGroup] = useState("Todos");
  const [query, setQuery] = useState("");
  const adjustmentsOnly = tab === adjustmentTab;
  const [nature, setNature] = useState("Todas");
  const [category, setCategory] = useState("");
  const [ticketStatus, setTicketStatus] = useState("");
  const [linkFilter, setLinkFilter] = useState("Todas");
  const [activeOnly, setActiveOnly] = useState(false);
  const [taskType, setTaskType] = useState("");
  const [showSchedule, setShowSchedule] = useState(false);
  const [editor, setEditor] = useState<Project | "new" | "teams" | null>(null);
  const location = useLocation();
  const [selection, setRecord] = useState<Ticket | Task | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [openedAlert, setOpenedAlert] = useState("");
  useEffect(() => {
    if (busy || openedAlert === location.key) return;
    const query = new URLSearchParams(location.search);
    if (query.has("resumo")) {
      setTab(0); setRecord(null); setOpenedAlert(location.key);
      return;
    }
    const type = query.has("ticket") ? "ticket" : "task";
    const id = Number(query.get(type));
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const target = (type === "ticket" ? data.tickets : data.tasks).find(r => r.id === id && r.phase === "implementation");
    setOpenedAlert(location.key);
    setUnavailable(!target);
    setRecord(target || null);
  }, [data, busy, location.key, location.search, openedAlert]);
  const record = selection && ("subject" in selection ? data.tickets : data.tasks).find(r => r.id === selection.id);
  const [showAllMonths, setShowAllMonths] = useState(false);
  const { config, today, users } = data;
  const options = projectOptions(data, filters.phase);
  const people = users.filter(u => options.some(p => includesPerson(p, u)));
  const names = (ids: number[]) => people.filter(u => ids.includes(u.id)).map(u => u.name).join(", ");
  const valid = !!filters.from && !!filters.to && filters.from >= "2026-01-01" && filters.from <= filters.to && filters.to <= today;
  const clearSearch = () => {
    setNature("Todas");
    setTicketStatus("");
    setCategory("");
    setLinkFilter("Todas");
    setQuery("");
    setGroup("Todos");
    setActiveOnly(false);
    setTaskType("");
  };
  const update = (patch: Partial<Filter>) => {
    if (patch.phase && patch.phase !== filters.phase && (tab === 7 || tab === 9)) setTab(0);
    setFilters({ ...filters, ...patch });
    setShowAllMonths(false);
    clearSearch();
  };
  const view = selectPortfolio(data, filters, user);
  const { tickets, tasks, backlog, solved, opened } = view;
  const report = monitor(data,view,filters);
  const summaries = report.projects.map(s=>({...s,atRisk:s.level==="Crítico" || s.level==="Atenção"}));
  const openRecord = (r: Task | Ticket) => {
    if ("viaTicket" in r && r.viaTicket) setRecord(data.tickets.find(t=>t.id===r.viaTicket && t.client===r.client) ?? null);
    else setRecord(r);
  };
  const panel = <ProjectMonitor key={JSON.stringify([tab,filters.phase,filters.client,filters.person,filters.scope,filters.from,filters.to])}
    {...{report,data,view,user,canEdit,refresh,tab,filters}} open={openRecord}
    navigate={(value,client)=>{update({client:client || ""});setTab(value);}} />;
  const score = results(solved);
  const active = summaries.filter(s => !s.p.pending && !s.p.live && (!s.p.start || s.p.start <= today));
  const flagged = summaries.filter(s => s.atRisk);
  const monthly = valid ? months(filters.from, filters.to, opened, solved) : [];
  const historyStart = today.slice(0, 4) + "-01-01";
  const history = showAllMonths && valid ? selectPortfolio(data, { ...filters, from: historyStart, to: today }, user) : null;
  const chart = history ? months(historyStart, today, history.opened, history.solved) : monthly;
  const max = Math.max(1, ...chart.flatMap(m => [m.opened, m.solved]));
  const source = adjustmentsOnly ? view.adjustments : group === "Resolvidos" || group === "SLA fora do prazo" ? solved : tickets;
  const matrix = categoryMatrix(tickets);
  const statuses = adjustmentsOnly ? categoryMatrix(view.adjustments).statuses : matrix.statuses;
  const activeStatus = statuses.includes(ticketStatus) ? ticketStatus : "";
  const candidates = source.filter(t => (nature === "Todas" || t.adjustment === nature)
    && (!category || categoryOf(t) === category) && (!activeStatus || statusOf(t) === activeStatus) && matchesRecord(t, query));
  const rows = candidates.filter(t => groups[group](t) && taskFilters[linkFilter](t));
  const work = tasks.filter(t => (!activeOnly || t.active) && (!taskType || t.type === taskType) && matchesRecord(t, query));
  const inspect = (name: string, patch?: Partial<Filter>) => {
    update(patch || {});
    setGroup(name);
    setTab(1);
  };
  function drill(category: string, status: string) {
    inspect("Todos");
    setCategory(category);
    setTicketStatus(status);
  }
  const count = (n: number, category: string, status: string) => n ?
    <Button key={status || "total"} size="small" aria-label={`${category || "Todas as categorias"} · ${status || "Todos os status"} · ${n} ${n === 1 ? "atendimento" : "atendimentos"}`}
      onClick={() => drill(category, status)}>{n}</Button> : "—";
  function saveCsv(content: string, name: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    a.download = `${name}-${today}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function download() {
    const exported = tab === 1 || adjustmentsOnly ? rows : tickets;
    const linkedIds = new Set(exported.flatMap(t => t.tasks));
    const selectedIds = new Set(exported.map(t => t.id));
    const exportedTasks = tab === 3 ? work : tab === 1 || adjustmentsOnly ? data.tasks.filter(t => linkedIds.has(t.id)) : tasks;
    const lines = [
      ["SIMER", filters.phase === "production" ? "Pós-virada" : "Implantação", filters.scope, filters.from, filters.to, "Consulta", data.asOf],
      ["Projeto", "Etapa", "Líder", "Consultores", "Previsão", "Virada", "Progresso (%)", "Alertas"],
      ...summaries.map(({ p, reasons }) => [p.client, p.stage, p.lead && names([p.lead]), names(p.consultants), p.forecast, p.live, p.progress, reasons.join(", ")]),
      [], ["Categoria", ...matrix.statuses, "Total"],
      ...matrix.rows.map(r => [r.category, ...r.cells, r.total]),
      ["Total", ...matrix.totals, matrix.total],
      [], ["Mês", "Abertos no mês", "Resolvidos", "SLA", "Cobertura", "Média"],
      ...monthly.map(m => [m.month, m.opened, m.solved, m.sla, m.coverage, m.average]),
      [], ["Ticket", "Cliente", "Organização de origem", "Assunto", "Responsável", "Equipe", "Status", "Categoria", "Natureza", "Abertura", "Solução", "SLA", "Vencido", "Dados incompletos"],
      ...exported.map(t => [t.id, t.client, t.sourceClient || t.client, t.subject, t.owner, t.squad, t.status, t.category, t.adjustment, t.created, t.completed, t.sla === "within" ? "No prazo" : t.sla === "outside" ? "Fora" : "", t.overdue ? "Sim" : "", t.missing.join(", ")]),
      [], ...taskLinkRows(exported),
      [], ["Task", "Tipo", "Cliente", "Título", "Responsável", "Situação", "Versão", "Tickets"],
      ...exportedTasks.map(t => [t.id, t.type, t.client, t.title, t.owner, t.state, t.version, t.linked.filter(id => tab === 3 || selectedIds.has(id)).join(", ")]),
    ];
    saveCsv(csv(lines), "implantacao-simer");
  }
  const projectTable = (onlyRisk: boolean) => <GridTable labels={["Projeto", "Etapa", "Previsão / virada", "Progresso", "Abertos", "Tasks ativas", "Situação", "Projeto e equipe"]}
    rows={(onlyRisk ? flagged : summaries).map(({ p, rows: pending, pending: items, atRisk, reasons }) => ({ id: p.client, cells: [
      <Button key="client" size="small" sx={{ textAlign: "left", whiteSpace: "normal", minWidth: 110, maxWidth: 230, justifyContent: "start", overflowWrap: "anywhere" }} title={p.client} onClick={() => inspect("Todos", { client: p.client })}>{short(p.client)}</Button>,
      p.live ? "Produção" : p.stage, formatDate(p.live || p.forecast),
      p.progress === null ? "—" : <Stack key="progress" direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <LinearProgress sx={{ width: 64 }} variant="determinate" value={p.progress} /> <span>{p.progress}%</span>
      </Stack>,
      <Button key="open" size="small" onClick={() => inspect("Em aberto", { client: p.client })}>{pending.length}</Button>,
      <Button key="tasks" size="small" onClick={() => { update({ client: p.client }); setActiveOnly(true); setTab(3); }}>{items.length}</Button>,
      <Chip key="risk" sx={{ maxWidth: 215, height: "auto", "& .MuiChip-label": { py: .5, whiteSpace: "normal" } }} size="small" variant="outlined" color={atRisk ? "warning" : "default"} label={p.productionOnly ? "Produção" : p.pending ? "A confirmar" : p.live ? (filters.phase === "production" ? "Produção" : "Histórico") : reasons.join(" · ") || (p.forecast ? "Sem alerta" : "Sem previsão")} />,
      <Stack key="team" sx={{ maxWidth: 320, whiteSpace: "normal", minWidth: 160 }}>
        {canEdit && !p.productionOnly && <Button size="small" disabled={busy} sx={{ alignSelf: "start" }} onClick={() => setEditor(p)}>Editar projeto</Button>}
        <Typography variant="caption">{p.lead ? names([p.lead]) || "Líder inativo" : "Sem líder"} · {names(p.consultants) || "Sem consultores"}</Typography>
        {p.blocker && <Typography variant="body2" color="warning.main" sx={{ overflowWrap: "anywhere" }}>{p.blocker}</Typography>}
        {p.notes && <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>{p.notes}</Typography>}
      </Stack>,
    ] }))} />;
  const partial = !config.teams.length || !people.length;
  const mapping = "Mapeamento parcial. Confira as equipes do Movidesk e os usuários vinculados antes de avaliar a participação individual.";
  const solvedCard = { title: "Resolvidos", value: solved.length, subtitle: "No período", info: "Atendimentos com solução no período, independentemente da abertura.", onClick: () => inspect("Resolvidos") };
  const slaCard = { title: "SLA de solução", value: score.sla, subtitle: score.coverage, info: "Percentual de soluções no prazo entre os tickets com medição no Movidesk.", progress: score.percent ?? undefined, onClick: () => setTab(5) };
  const cards = [
    filters.phase === "production"
      ? { title: "Em produção", value: summaries.length, subtitle: "Após a virada", info: "Clientes da carteira de produção selecionada.", onClick: () => setTab(5) }
      : { title: "Em implantação", value: active.length, subtitle: flagged.length ? `${flagged.length} em risco` : "Projetos ativos", info: "Projetos iniciados sem entrada efetiva em produção. Selecione para consultar os riscos.", accent: flagged.length ? colors.warning : colors.green, onClick: () => setTab(4) },
    { title: "Em aberto", value: backlog.length, subtitle: "Saldo atual", info: "Atendimentos que continuam abertos, inclusive de meses anteriores.", accent: colors.info, onClick: () => inspect("Em aberto") },
    solvedCard,
    slaCard,
    { title: "Críticos", value: backlog.filter(groups["Críticos"]).length, subtitle: "Ainda em aberto", info: "Atendimentos em aberto com urgência crítica.", accent: colors.error, onClick: () => inspect("Críticos") },
    { title: "Vencidos", value: backlog.filter(groups.Vencidos).length, subtitle: "Exclui SLA pausado", info: "Chamados abertos que ultrapassaram o prazo de solução.", accent: colors.warning, onClick: () => inspect("Vencidos") },
    { title: "Com o Suporte", value: backlog.filter(groups["Com o Suporte"]).length, subtitle: "Equipe atual", info: "Atendimentos abertos em uma equipe de Suporte.", accent: colors.cyan, onClick: () => inspect("Com o Suporte") },
    { title: "Desenvolvimento", value: backlog.filter(groups["Com Desenvolvimento"]).length, subtitle: "Com tarefa ativa", info: "Atendimentos em aberto com tarefa ativa vinculada.", accent: colors.purple, onClick: () => inspect("Com Desenvolvimento") },
  ];
  return <Stack sx={{ minWidth: 0, width: "100%", gap: 1.75, containerType: "inline-size", "& > :first-of-type": { mb: 0 } }}>
    <ImplementationHeader {...{ filters, options, people, data, admin, canEdit, busy, valid, update, refresh, download }}
      reset={() => update(initial)} schedule={() => setShowSchedule(true)} edit={setEditor} />
    <SourceHealth data={data} />
    {busy && <LinearProgress />}
    {unavailable && <Alert severity="info" onClose={() => setUnavailable(false)}>O registro deste aviso não está mais disponível na sua carteira.</Alert>}
    {!config.projects.length ? <Alert severity="info">Nenhum projeto vinculado ao seu usuário. A administração pode adicionar seu nome em Editar projeto.</Alert>
      : !valid ? <Alert severity="warning">Selecione um período válido entre 01/01/2026 e hoje.</Alert> : <>
      <Box sx={{ borderBottom: 1, borderColor: "divider", minWidth: 0 }}>
        <Tabs aria-label="Seções da Central de Implantação" value={tab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile
          sx={{ "& .MuiTab-root": { px: 1.6, minWidth: 0, textTransform: "none", whiteSpace: "nowrap", maxWidth: "none" } }}
          onChange={(_, value) => {
            if (value === 9 && filters.phase !== "production") update({phase:"production",client:"",person:0});
            if (value === 7 && filters.phase !== "implementation") update({phase:"implementation",client:"",person:0});
            setTab(value); clearSearch();
          }}>
          {tabs.filter(([id])=>(id!==7 || !!data.monitoring?.plan || tab===7) && (id!==9 || data.production)).map(([index, label]) => <Tab key={index} value={index} label={<Box component="span" sx={{ ...row, flexWrap: "nowrap" }}>
            {label}
            {index === adjustmentTab && <Chip component="span" label={view.adjustments.length} size="small" sx={{ height: 20 }} />}
            {index === 2 && partial && <Tooltip title={mapping}><WarningAmberRounded aria-label="Mapeamento parcial" color="warning" sx={{ fontSize: 17 }} /></Tooltip>}
            {index === 4 && flagged.length > 0 && <Tooltip title={flagged.map(s => short(s.p.client)).join(", ")}>
              <Chip component="span" size="small" color="warning" label={flagged.length} sx={{ height: 20 }} />
            </Tooltip>}
          </Box>} />)}
        </Tabs>
      </Box>
      {[7,8,9].includes(tab) && panel}
      {tab === 0 && <>
        <KpiGrid sx={metrics}>
          {cards.map(card => <KpiCard key={card.title} density="compact" {...card} />)}
        </KpiGrid>
        {panel}
        <ExecutiveSection compact title="Atendimentos por categoria e status" icon={<BarChartRounded />} accent={colors.green}
          subtitle={`${matrix.total} ${matrix.total === 1 ? "ticket único" : "tickets únicos"} · Selecione uma quantidade para abrir a lista.`}
          action={<SectionInfo title="Inclui aberturas e soluções do período e pendências anteriores. Cada ticket conta uma vez." />}>
          <GridTable numericSummary labels={["Categoria", ...matrix.statuses, "Total"]} rows={matrix.total ? [
            ...matrix.rows.map(r => ({ id: "cat-" + r.category, cells: [r.category,
              ...r.cells.map((n,i) => count(n, r.category, matrix.statuses[i])), count(r.total, r.category, "")] })),
            { id: "total", cells: ["Total", ...matrix.totals.map((n,i) => count(n, "", matrix.statuses[i])), count(matrix.total, "", "")] },
          ] : []} />
        </ExecutiveSection>
        <ExecutiveSection compact title="Carteira de projetos" icon={<FolderOpenRounded />} action={<Chip size="small" label={summaries.length} />}>
          {!tickets.length && <Alert severity="info" sx={{ mb: 1 }}>Nenhum atendimento encontrado. Confira o período, os vínculos e a sincronização do Movidesk.</Alert>}
          {projectTable(false)}
        </ExecutiveSection>
      </>}
      {adjustmentsOnly && <KpiGrid sx={metrics}>
        {[
          ["Com tarefa", "Ao menos um vínculo", colors.info],
          ["Sem tarefa", "Sem vínculo identificado", colors.warning],
          ["Em andamento", "Há tarefa ativa", colors.cyan],
          ["Todas concluídas", "Nenhuma tarefa pendente", colors.green],
        ].map(([key, subtitle, accent]) => <KpiCard key={key} title={key} subtitle={subtitle} density="compact" accent={accent}
          value={candidates.filter(taskFilters[key]).length} active={linkFilter === key}
          info="Cada atendimento conta uma vez, incluindo os fechados antes do período com tarefa ainda ativa. Evoluções sem natureza definida ficam em A classificar."
          onClick={() => setLinkFilter(linkFilter === key ? "Todas" : key)} />)}
      </KpiGrid>}
      {(tab === 1 || adjustmentsOnly || tab === 3) && <Paper variant="outlined" sx={{ ...row, p: 1.75, borderRadius: "var(--hub-radius-lg)",
        "& .MuiTextField-root": { minWidth: 0, flex: "1 1 160px" }, "& .MuiTextField-root:first-of-type": { flex: "2 1 260px" } }}>
        <TextField size="small" label="Buscar" placeholder="ID, título, status ou versão" value={query} onChange={e => setQuery(e.target.value)} sx={{ flex: 1, minWidth: 245 }} />
        {adjustmentsOnly ? <TextField select size="small" label="Natureza" value={nature} sx={{ minWidth: 160 }} onChange={e => setNature(e.target.value)}>
          {["Todas", "Adequação", "Melhoria", "A classificar"].map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField> : tab === 1 ? <TextField select size="small" label="Atendimentos" value={group} sx={{ minWidth: 190 }} onChange={e => setGroup(e.target.value)}>
          {Object.keys(groups).map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField> : <TextField select size="small" label="Tipo de task" value={taskType || "*"} sx={{ minWidth: 180 }} onChange={e => setTaskType(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todos</MenuItem>{["Correção Clientes", "Evolução", "APOIO"].map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab === 3 && <TextField select size="small" label="Atividade" value={activeOnly ? "active" : "all"}
          onChange={e=>setActiveOnly(e.target.value==="active")}><MenuItem value="all">Todas</MenuItem><MenuItem value="active">Somente ativas</MenuItem></TextField>}
        {tab === 1 && <TextField select size="small" label="Categoria" value={category || "*"} sx={{ minWidth: 150 }}
          onChange={e => setCategory(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todas</MenuItem>{matrix.rows.map(r => <MenuItem key={r.category} value={r.category}>{r.category}</MenuItem>)}
        </TextField>}
        {tab !== 3 && <TextField select size="small" label="Status" value={activeStatus || "*"}
          sx={{ minWidth: 175 }} onChange={e => setTicketStatus(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todos</MenuItem>{statuses.map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab !== 3 && <TextField select size="small" label="Tarefas" value={linkFilter} sx={{ minWidth: 175 }} onChange={e => setLinkFilter(e.target.value)}>
          {Object.keys(taskFilters).map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab !== 3 && <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={!rows.length}
          onClick={() => saveCsv(mondayCsv(rows), "tickets-monday")}>CSV para Monday</Button>}
        <Chip label={`${tab === 3 ? work.length : rows.length} registros`} />
      </Paper>}
      {(tab === 1 || adjustmentsOnly) && <GridTable labels={["Ticket e assunto", "Movidesk", "Tarefa e status", "Responsável", "Abertura", "Prazo"]}
        rows={rows.map(t => ({ id: t.id, cells: [<TitleCell key="ticket" record={t} select={setRecord} />,
          <Stack key="status" spacing={.4} sx={{ alignItems: "start" }}>
            <Chip size="small" variant="outlined" color={t.solved ? "success" : t.paused ? "warning" : t.open ? "info" : "default"} label={t.status || "Sem status"} />
            <Typography variant="caption" color={t.critical ? "error.main" : "text.secondary"}>{[t.adjustment || t.category, t.urgency].filter(Boolean).join(" · ")}</Typography></Stack>,
          <TaskProgress key="task" ticket={t} select={setRecord} />,
          <Stack key="owner" sx={{ minWidth: 140, maxWidth: 220, whiteSpace: "normal" }}><Typography variant="body2">{t.owner || "—"}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 220, whiteSpace: "normal" }}>{t.squad}</Typography></Stack>,
          formatDate(t.created), t.overdue ? <Chip key="due" size="small" color="error" label="Vencido" /> : t.paused ? "Pausado" : t.due ? new Date(t.due).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—",
        ] }))} />}
      {tab === 2 && <ExecutiveSection compact title="Participação dos consultores" icon={<GroupsOutlined />}
        subtitle="Cada ticket conta uma vez por participante. O total da carteira considera IDs únicos.">
        {partial && <Alert severity="info" sx={{ mb: 1 }} action={admin ? <Button disabled={busy} onClick={() => setEditor("teams")}>Equipes</Button> : undefined}>{mapping}</Alert>}
        <GridTable numericSummary labels={["Participante", "Participações", "Em aberto como responsável", "Críticos", "Resolvidos", "SLA", "Média de solução"]}
          rows={people.filter(m => summaries.some(({ p }) => includesPerson(p, m))).map(m => {
            const involved = (t: Ticket) => t.participants.includes(m.id);
            const done = solved.filter(involved);
            const stats = results(done);
            return { id: m.id, cells: [<Button key="person" sx={{ maxWidth: 260, textAlign: "left", whiteSpace: "normal", minWidth: 175 }} onClick={() => inspect("Todos", { person: m.id })}>{m.name}</Button>, tickets.filter(involved).length,
              backlog.filter(t => t.assigned.includes(m.id)).length, backlog.filter(t => t.critical && involved(t)).length, done.length, stats.sla, stats.average] };
          })} />
      </ExecutiveSection>}
      {tab === 3 && <GridTable labels={["Task e título", "Tipo", "Status", "Responsável", "Abertura", "Versão", "Tickets"]}
        rows={work.map(t => ({ id: t.client+":"+t.id, cells: [<TitleCell key="task" record={t} select={openRecord} />, t.type,
          <Chip key="state" size="small" variant="outlined" color={t.blocked ? "error" : t.active ? "info" : t.completed ? "success" : "default"} label={t.state || "Sem status"} />,
          <Typography key="owner" variant="body2" sx={{ minWidth: 130, maxWidth: 220, whiteSpace: "normal" }}>{t.owner || "—"}</Typography>,
          formatDate(t.created), t.version, t.linked.length] }))} />}
      {tab === 4 && <ExecutiveSection compact title="Projetos em risco" accent={colors.warning} icon={<WarningAmberRounded />}
        action={<Chip size="small" label={flagged.length} color={flagged.length ? "warning" : "default"} />}
        subtitle="Alertas de prazo, chamados críticos, impedimentos e tarefas bloqueadas.">
        <Stack spacing={1.5}>
          {projectTable(true)}
        <Box sx={row}>{["Críticos", "Vencidos", "Dados incompletos"].map(k => <Button variant="outlined" key={k} onClick={() => inspect(k)}>{k} · {tickets.filter(groups[k]).length}</Button>)}</Box>
        <Typography variant="body2">Verificamos responsável e categoria. Nos finalizados, verificamos também causa e data de solução.</Typography>
        {tasks.filter(t => t.blocked).map(t => <Alert severity="warning" key={t.client+":"+t.id} action={<Button onClick={() => openRecord(t)}>Abrir</Button>}>Task bloqueada · #{t.id} · {t.title}</Alert>)}
        </Stack>
      </ExecutiveSection>}
      {tab === 5 && <Stack spacing={1.75}>
        <Box sx={row}>
          <Typography variant="h6" sx={{ mr: "auto" }}>Resultados do período</Typography>
          <Button size="small" onClick={() => update({ from: today.slice(0,8) + "01", to: today })}>Este mês</Button>
          <Button size="small" onClick={() => {
            const start = new Date(today.slice(0,8) + "01T00:00:00Z");
            start.setUTCMonth(start.getUTCMonth() - 5);
            const from = start.toISOString().slice(0,10);
            update({ from: from < "2026-01-01" ? "2026-01-01" : from, to: today });
          }}>Últimos 6 meses</Button>
        </Box>
        <KpiGrid sx={metrics}>
          <KpiCard density="compact" title="Aberturas" value={opened.length} subtitle="No período" accent={colors.info} info="Tickets criados no período selecionado." />
          <KpiCard density="compact" {...solvedCard} />
          <KpiCard density="compact" title="Tempo médio" value={score.average} subtitle={`${score.timed} medições`} accent={colors.cyan} info="Tempo corrido entre a abertura e a solução ou o fechamento." />
          <KpiCard density="compact" {...slaCard} info="Selecione para investigar soluções fora do prazo. O SLA considera apenas tickets com medição." onClick={() => inspect("SLA fora do prazo")} />
        </KpiGrid>
        {panel}
        <ResultCharts view={view} from={filters.from} to={filters.to} onClient={client => inspect("Em aberto", {client})} />
      </Stack>}
      {(tab === 0 || tab === 5) && <ExecutiveSection compact title="Evolução mensal" icon={<QueryStatsRounded />}
        subtitle={history ? "Ano atual" : "Período selecionado"}
        action={<Button size="small" variant="outlined" onClick={() => setShowAllMonths(!showAllMonths)}>{showAllMonths ? "Usar período filtrado" : "Comparar meses do ano"}</Button>}>
        <GridTable labels={["Mês", "Aberturas", "Soluções", "SLA", "Medição", "Tempo médio"]} rows={chart.map(m => ({
          id: m.month, cells: [m.month.split("-").reverse().join("/"), ...[m.opened, m.solved].map((n, i) => <Box key={i} sx={{ ...row, flexWrap: "nowrap" }}>
            <LinearProgress variant="determinate" color={i ? "primary" : "info"} value={100 * n / max} sx={{ height: 7, borderRadius: 4, width: "70%", minWidth: 64 }} />{n}
          </Box>), <Box key="sla" sx={{ minWidth: 92 }}>
            <Typography variant="body2">{m.sla}</Typography>
            {m.percent !== null && <LinearProgress variant="determinate" value={m.percent} sx={{ mt: .5, height: 5, borderRadius: 4 }} />}
          </Box>, m.coverage, m.average],
        }))} />
      </ExecutiveSection>}
    </>}
    {showSchedule && <GoLiveDialog config={config} canEdit={canEdit} close={() => setShowSchedule(false)} saved={() => { setShowSchedule(false); refresh(); }} />}
    {editor && <ProjectEditor config={config} recipients={data.recipients ?? []} users={users.filter(u => u.id > 0)} selected={editor} admin={admin} close={() => setEditor(null)} saved={() => { setEditor(null); refresh(); }} />}
    {record && <RecordDrawer record={record} select={setRecord} users={users} tasks={data.tasks} tickets={data.tickets} />}
  </Stack>;
}

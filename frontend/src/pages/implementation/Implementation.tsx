import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { Alert, Box, Button, CardActionArea, Chip, CircularProgress, LinearProgress, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import { DownloadOutlined, RefreshOutlined } from "@mui/icons-material";
import { api, getApiErrorMessage } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { ResultCharts } from "./ResultCharts";
import { GoLiveDialog } from "./GoLiveDialog";
import { ProjectEditor } from "./ProjectEditor";
import { GridTable, RecordDrawer, TaskProgress, TitleCell } from "./Records";
import { categoryMatrix, categoryOf, statusOf, includesPerson, mondayCsv, projectOptions, csv, formatDate, groups, months, matchesRecord, taskFilters, taskLinkRows, results, scopes, selectPortfolio, short, type Data, type Filter, type Project, type Task, type Ticket } from "./portfolio";

const adjustmentTab = 6;
const tabs = [[0, "Visão geral"], [1, "Atendimentos"], [adjustmentTab, "Adequações e melhorias"],
  [2, "Consultores"], [3, "Tasks"], [4, "Riscos e qualidade"], [5, "Resultados"]] as const;
const frame = { p: { xs: 1.5, md: 2.25 }, minWidth: 0, borderRadius: 3 };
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
      const res = await api.get<Data>("/implementation", { signal });
      if (!signal?.aborted) { setData(res.data); setLoadedKey(location.key); }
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
    setTaskType("");
  };
  const update = (patch: Partial<Filter>) => {
    setFilters({ ...filters, ...patch });
    setShowAllMonths(false);
    clearSearch();
  };
  const view = selectPortfolio(data, filters, user);
  const { tickets, tasks, backlog, solved, summaries, opened } = view;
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
  const work = tasks.filter(t => (!taskType || t.type === taskType) && matchesRecord(t, query));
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
      <Button key="client" size="small" title={p.client} onClick={() => inspect("Todos", { client: p.client })}>{short(p.client)}</Button>,
      p.live ? "Produção" : p.stage, formatDate(p.live || p.forecast),
      p.progress === null ? "—" : <Stack key="progress" direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <LinearProgress sx={{ width: 64 }} variant="determinate" value={p.progress} /> <span>{p.progress}%</span>
      </Stack>,
      <Button key="open" size="small" onClick={() => inspect("Em aberto", { client: p.client })}>{pending.length}</Button>,
      <Button key="tasks" size="small" onClick={() => { update({ client: p.client }); setTab(3); }}>{items.length}</Button>,
      <Chip key="risk" size="small" variant="outlined" color={atRisk ? "warning" : "default"} label={p.productionOnly ? "Produção" : p.pending ? "A confirmar" : p.live ? (filters.phase === "production" ? "Produção" : "Histórico") : reasons.join(" · ") || (p.forecast ? "Sem alerta" : "Sem previsão")} />,
      <Stack key="team" sx={{ maxWidth: 320, whiteSpace: "normal", minWidth: 160 }}>
        {canEdit && !p.productionOnly && <Button size="small" disabled={busy} sx={{ alignSelf: "start" }} onClick={() => setEditor(p)}>Editar projeto</Button>}
        <Typography variant="caption">{p.lead ? names([p.lead]) || "Líder inativo" : "Sem líder"} · {names(p.consultants) || "Sem consultores"}</Typography>
        {p.blocker && <Typography variant="body2" color="warning.main" sx={{ overflowWrap: "anywhere" }}>{p.blocker}</Typography>}
        {p.notes && <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>{p.notes}</Typography>}
      </Stack>,
    ] }))} />;
  const cards: [string, string | number, string, () => void][] = [
    filters.phase === "production" ? ["Projetos em produção", summaries.length, "Após a virada", () => setTab(5)]
      : ["Projetos em implantação", active.length, `${flagged.length} em risco`, () => setTab(4)],
    ["Em aberto", backlog.length, "Saldo atual", () => inspect("Em aberto")],
    ["Resolvidos", solved.length, "No período", () => inspect("Resolvidos")],
    ["Críticos", backlog.filter(groups["Críticos"]).length, "Ainda em aberto", () => inspect("Críticos")],
    ["Vencidos", backlog.filter(groups.Vencidos).length, "Exclui SLA pausado", () => inspect("Vencidos")],
    ["Com o Suporte", backlog.filter(groups["Com o Suporte"]).length, "Equipe atual", () => inspect("Com o Suporte")],
    ["Com Desenvolvimento", backlog.filter(groups["Com Desenvolvimento"]).length, "Task ativa vinculada", () => inspect("Com Desenvolvimento")],
    ["SLA de solução", score.sla, score.coverage, () => setTab(5)],
  ];
  return <Stack spacing={2} sx={{ minWidth: 0, width: "100%" }}>
    <Paper variant="outlined" sx={{ ...frame, borderLeft: 4, borderLeftColor: "primary.main" }}>
      <Box sx={row}>
        <Box sx={{ mr: "auto" }}>
          <Typography variant="overline" color="primary" sx={{ fontWeight: 850 }}>SIMER · Projetos</Typography>
          <Box sx={row}>
            <Typography variant="h5" component="h1" sx={{ fontWeight: 850 }}>Central de Implantação</Typography>
            {!canEdit && <Chip size="small" variant="outlined" label="Somente leitura" />}
          </Box>
          <Typography variant="caption" color="text.secondary">Dados locais consultados em {new Date(data.asOf).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · Brasília</Typography>
        </Box>
        <Button variant="outlined" disabled={busy} onClick={() => setShowSchedule(true)}>Escala de go-live</Button>
        {admin && <><Button disabled={busy} onClick={() => setEditor("teams")}>Equipes</Button>
          <Button disabled={busy} variant="outlined" onClick={() => setEditor("new")}>Novo projeto</Button></>}
        <Button startIcon={<RefreshOutlined />} onClick={refresh} disabled={busy}>Atualizar</Button>
        <Button variant="contained" disabled={!valid || busy} startIcon={<DownloadOutlined />} onClick={download}>Exportar CSV</Button>
      </Box>
      <Box sx={{ display: "grid", gap: 1.25, mt: 2, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,165px),1fr))" }}>
        <TextField select label="Projeto" size="small" value={filters.client || "*"} onChange={e => update({ client: e.target.value === "*" ? "" : e.target.value, person: 0 })}>
          <MenuItem value="*">Todos</MenuItem>{options.map(p => <MenuItem key={p.client} value={p.client}>{short(p.client)}{p.pending && " · A confirmar"}</MenuItem>)}
        </TextField>
        <TextField select label="Visão" size="small" value={filters.scope} onChange={e => update({ scope: e.target.value, person: 0 })}>
          {scopes.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
        </TextField>
        <TextField select label="Participante" size="small" value={filters.person} onChange={e => update({ person: Number(e.target.value) })}>
          <MenuItem value={0}>Todos</MenuItem>{people.map(m => <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}
        </TextField>
        {data.production && <TextField select label="Carteira" size="small" value={filters.phase} onChange={e => update({ phase: e.target.value, client: "", person: 0 })}>
          <MenuItem value="implementation">Implantação</MenuItem><MenuItem value="production">Produção</MenuItem>
        </TextField>}
        {(["from", "to"] as const).map(k => <TextField key={k} size="small" label={k === "from" ? "De" : "Até"} type="date"
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: "2026-01-01", max: today } }}
          value={filters[k]} onChange={e => update({ [k]: e.target.value })} />)}
      </Box>
      <Box sx={{ ...row, mt: 1 }}>
        <Typography variant="caption" sx={{ flex: 1, minWidth: 200 }} color="text.secondary">
          {filters.scope === "Equipe" ? "Equipe atual, histórico, abertura ou ação de integrante vinculado."
            : filters.scope === "Compartilhados" ? "Participação da Implantação com Suporte atual ou task ativa."
            : filters.scope === "Minha operação" ? "Atendimentos sob sua responsabilidade atual." : "Tickets públicos dos projetos selecionados. Para a Coopermutum, inclui chamados da SIAGRI SISTEMAS identificados pelo título."}
          {" "}O período seleciona aberturas e soluções. Pendências atuais incluem meses anteriores.
        </Typography>
        <Button size="small" onClick={() => update({ from: today.slice(0, 4) + "-01-01", to: today })}>Este ano</Button>
        <Button size="small" onClick={() => update(initial)}>Limpar filtros</Button>
      </Box>
    </Paper>
    {busy && <LinearProgress />}
    {unavailable && <Alert severity="info" onClose={() => setUnavailable(false)}>O registro deste aviso não está mais disponível na sua carteira.</Alert>}
    {!config.projects.length ? <Alert severity="info">Nenhum projeto vinculado ao seu usuário. A administração pode adicionar seu nome em Editar projeto.</Alert>
      : !valid ? <Alert severity="warning">Selecione um período válido entre 01/01/2026 e hoje.</Alert> : <>
      {(!config.teams.length || !people.length) && <Alert severity="info">Mapeamento parcial. Confira os nomes de equipe no Movidesk e os usuários dos projetos antes de avaliar a participação individual.</Alert>}
      {tab !== 4 && flagged.length > 0 && <Alert severity="warning" action={<Button color="inherit" onClick={() => setTab(4)}>Ver riscos</Button>}>
        {flagged.length === 1 ? "Projeto em risco" : "Projetos em risco"} · {flagged.map(s => short(s.p.client)).join(", ")}
      </Alert>}
      <Tabs value={tab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile onChange={(_, value) => { setTab(value); clearSearch(); }}>
        {tabs.map(([index, label]) => <Tab key={index} value={index} label={index === adjustmentTab ? `${label} (${view.adjustments.length})` : label} />)}
      </Tabs>
      {tab === 0 && <>
        <Box sx={{ display: "grid", gap: 1.25, gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" } }}>
          {cards.map(([label, value, caption, action]) => <Paper variant="outlined" key={label} sx={{ borderRadius: 3, overflow: "hidden" }}>
            <CardActionArea onClick={action} sx={{ p: 1.8, height: "100%", textAlign: "left" }}>
              <Typography variant="body2" color="text.secondary">{label}</Typography>
              <Typography variant="h5" sx={{ fontWeight: 850, my: .5 }} color={value && ["Críticos", "Vencidos"].includes(label) ? "error.main" : "text.primary"}>{value}</Typography>
              <Typography variant="caption" color="text.secondary">{caption}</Typography>
            </CardActionArea>
          </Paper>)}
        </Box>
        <Paper variant="outlined" sx={{ ...frame, minWidth: 0 }}>
          <Typography variant="h6">Atendimentos por categoria e status</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {matrix.total} {matrix.total === 1 ? "ticket único" : "tickets únicos"} · Aberturas e soluções do período mais pendências anteriores. Selecione um número para ver os chamados.
          </Typography>
          <GridTable labels={["Categoria", ...matrix.statuses, "Total"]} rows={matrix.total ? [
            ...matrix.rows.map(r => ({ id: "cat-" + r.category, cells: [r.category,
              ...r.cells.map((n,i) => count(n, r.category, matrix.statuses[i])), count(r.total, r.category, "")] })),
            { id: "total", cells: ["Total", ...matrix.totals.map((n,i) => count(n, "", matrix.statuses[i])), count(matrix.total, "", "")] },
          ] : []} />
        </Paper>
        <Typography variant="h6">Carteira de projetos</Typography>
        {!tickets.length && <Alert severity="info">Nenhum atendimento encontrado. Confira o período, os vínculos e a última sincronização do Movidesk.</Alert>}
        {projectTable(false)}
      </>}
      {adjustmentsOnly && <>
        <Typography variant="body2" color="text.secondary">
          Cada atendimento conta uma vez, inclusive se foi fechado em outro mês e a tarefa continua ativa. Evoluções sem natureza definida ficam em “A classificar”.
        </Typography>
        <Box sx={{ display: "grid", gap: 1.25, gridTemplateColumns: { xs: "repeat(2,minmax(0,1fr))", md: "repeat(4,minmax(0,1fr))" } }}>
          {["Com tarefa", "Sem tarefa", "Em andamento", "Todas concluídas"].map(key => <Paper variant="outlined" key={key}
            sx={{ borderRadius: 3, overflow: "hidden", borderColor: linkFilter === key ? "primary.main" : "divider" }}>
            <CardActionArea aria-pressed={linkFilter === key} onClick={() => setLinkFilter(linkFilter === key ? "Todas" : key)} sx={{ p: 1.75 }}>
              <Typography variant="body2" color="text.secondary">{key}</Typography>
              <Typography variant="h5" sx={{ fontWeight: 800 }}>{candidates.filter(taskFilters[key]).length}</Typography>
            </CardActionArea>
          </Paper>)}
        </Box>
      </>}
      {(tab === 1 || adjustmentsOnly || tab === 3) && <Box sx={row}>
        <TextField size="small" label="Buscar por ID, título, status ou versão" value={query} onChange={e => setQuery(e.target.value)} sx={{ flex: 1, minWidth: 245 }} />
        {adjustmentsOnly ? <TextField select size="small" label="Natureza" value={nature} sx={{ minWidth: 160 }} onChange={e => setNature(e.target.value)}>
          {["Todas", "Adequação", "Melhoria", "A classificar"].map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField> : tab === 1 ? <TextField select size="small" label="Atendimentos" value={group} sx={{ minWidth: 190 }} onChange={e => setGroup(e.target.value)}>
          {Object.keys(groups).map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField> : <TextField select size="small" label="Tipo de task" value={taskType || "*"} sx={{ minWidth: 180 }} onChange={e => setTaskType(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todos</MenuItem>{["Correção Clientes", "Evolução", "APOIO"].map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab === 1 && <TextField select size="small" label="Categoria" value={category || "*"} sx={{ minWidth: 150 }}
          onChange={e => setCategory(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todas</MenuItem>{matrix.rows.map(r => <MenuItem key={r.category} value={r.category}>{r.category}</MenuItem>)}
        </TextField>}
        {tab !== 3 && <TextField select size="small" label="Status no Movidesk" value={activeStatus || "*"}
          sx={{ minWidth: 175 }} onChange={e => setTicketStatus(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todos</MenuItem>{statuses.map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab !== 3 && <TextField select size="small" label="Tarefas" value={linkFilter} sx={{ minWidth: 175 }} onChange={e => setLinkFilter(e.target.value)}>
          {Object.keys(taskFilters).map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab !== 3 && <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={!rows.length}
          onClick={() => saveCsv(mondayCsv(rows), "tickets-monday")}>CSV para Monday</Button>}
        <Chip label={`${tab === 3 ? work.length : rows.length} registros`} />
      </Box>}
      {(tab === 1 || adjustmentsOnly) && <GridTable labels={["Ticket e assunto", "Movidesk", "Tarefa e status", "Responsável", "Abertura", "Prazo"]}
        rows={rows.map(t => ({ id: t.id, cells: [<TitleCell key="ticket" record={t} select={setRecord} />,
          <Stack key="status"><Typography variant="body2">{t.status}</Typography>
            <Typography variant="caption" color={t.critical ? "error.main" : "text.secondary"}>{[t.adjustment || t.category, t.urgency].filter(Boolean).join(" · ")}</Typography></Stack>,
          <TaskProgress key="task" ticket={t} select={setRecord} />,
          <Stack key="owner"><Typography variant="body2">{t.owner || "—"}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 220, whiteSpace: "normal" }}>{t.squad}</Typography></Stack>,
          formatDate(t.created), t.overdue ? <Chip key="due" size="small" color="error" label="Vencido" /> : t.paused ? "Pausado" : t.due ? new Date(t.due).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—",
        ] }))} />}
      {tab === 2 && <>
        <Typography variant="body2">Cada ticket conta uma vez por participante. O total da carteira considera IDs únicos.</Typography>
        <GridTable labels={["Participante", "Participações", "Responsável atual em aberto", "Críticos", "Resolvidos", "SLA", "Média de solução"]}
          rows={people.filter(m => summaries.some(({ p }) => includesPerson(p, m))).map(m => {
            const involved = (t: Ticket) => t.participants.includes(m.id);
            const done = solved.filter(involved);
            const stats = results(done);
            return { id: m.id, cells: [<Button key="person" onClick={() => inspect("Todos", { person: m.id })}>{m.name}</Button>, tickets.filter(involved).length,
              backlog.filter(t => t.assigned.includes(m.id)).length, backlog.filter(t => t.critical && involved(t)).length, done.length, stats.sla, stats.average] };
          })} />
      </>}
      {tab === 3 && <GridTable labels={["Task e título", "Tipo", "Status", "Responsável", "Abertura", "Versão", "Tickets"]}
        rows={work.map(t => ({ id: t.id, cells: [<TitleCell key="task" record={t} select={setRecord} />, t.type, t.state, t.owner, formatDate(t.created), t.version, t.linked.length] }))} />}
      {tab === 4 && <>
        <Typography variant="h6">Projetos em risco · {flagged.length}</Typography>
        <Typography variant="body2">Impedimento registrado, previsão vencida, ticket crítico ou vencido, ou task bloqueada.</Typography>
        {projectTable(true)}
        <Box sx={row}>{["Críticos", "Vencidos", "Dados incompletos"].map(k => <Button variant="outlined" key={k} onClick={() => inspect(k)}>{k} · {tickets.filter(groups[k]).length}</Button>)}</Box>
        <Typography variant="body2">Verificamos responsável e categoria. Nos finalizados, verificamos também causa e data de solução.</Typography>
        {tasks.filter(t => t.blocked).map(t => <Alert severity="warning" key={t.id} action={<Button onClick={() => setRecord(t)}>Abrir</Button>}>Task bloqueada · #{t.id} · {t.title}</Alert>)}
      </>}
      {tab === 5 && <Stack spacing={1}>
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
        <Typography>{opened.length} aberturas · {solved.length} soluções · média de {score.average} em {score.timed} medições · SLA {score.sla} ({score.coverage})</Typography>
        <Typography variant="caption">Tempo corrido até a solução ou fechamento. O SLA usa apenas o resultado informado pelo Movidesk nos tickets finalizados com data. Meses sem medição exibem um traço.</Typography>
        <Button sx={{ alignSelf: "start" }} onClick={() => inspect("SLA fora do prazo")}>Investigar soluções fora do prazo</Button>
        <ResultCharts view={view} from={filters.from} to={filters.to} onClient={client => inspect("Em aberto", {client})} />
      </Stack>}
      {(tab === 0 || tab === 5) && <Paper variant="outlined" sx={frame}>
        <Box sx={{ ...row, mb: 1.5 }}>
          <Typography variant="h6" sx={{ mr: "auto" }}>Evolução mensal · {history ? "ano atual" : "período"}</Typography>
          <Button size="small" onClick={() => setShowAllMonths(!showAllMonths)}>{showAllMonths ? "Usar período filtrado" : "Comparar meses do ano"}</Button>
        </Box>
        <GridTable labels={["Mês", "Aberturas", "Soluções", "SLA", "Medição", "Tempo médio"]} rows={chart.map(m => ({
          id: m.month, cells: [m.month.split("-").reverse().join("/"), ...[m.opened, m.solved].map((n, i) => <Box key={i} sx={{ ...row, flexWrap: "nowrap" }}>
            <LinearProgress variant="determinate" color={i ? "primary" : "info"} value={100 * n / max} sx={{ height: 7, borderRadius: 4, width: "70%", minWidth: 64 }} />{n}
          </Box>), <Box key="sla" sx={{ minWidth: 92 }}>
            <Typography variant="body2">{m.sla}</Typography>
            {m.percent !== null && <LinearProgress variant="determinate" value={m.percent} sx={{ mt: .5, height: 5, borderRadius: 4 }} />}
          </Box>, m.coverage, m.average],
        }))} />
      </Paper>}
    </>}
    {showSchedule && <GoLiveDialog config={config} canEdit={canEdit} close={() => setShowSchedule(false)} saved={() => { setShowSchedule(false); refresh(); }} />}
    {editor && <ProjectEditor config={config} recipients={data.recipients ?? []} users={users.filter(u => u.id > 0)} selected={editor} admin={admin} close={() => setEditor(null)} saved={() => { setEditor(null); refresh(); }} />}
    {record && <RecordDrawer record={record} select={setRecord} users={users} tasks={data.tasks} tickets={data.tickets} />}
  </Stack>;
}

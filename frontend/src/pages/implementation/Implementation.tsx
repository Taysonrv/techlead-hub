import { Today, Capacity, Diagnostics, ProjectHistory } from "./OperationsPanels";
import { MatrixReview } from "./Tracking";
import { ProjectCards } from "./ProjectCards";
import { ContentState } from "../../components/ContentState";
import { canConfigureImplementation } from "../../utils/routineAccess";
import { Link, useLocation } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Chip, LinearProgress, MenuItem, Paper, Stack, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import { BarChartRounded, DownloadOutlined, FolderOpenRounded, GroupsOutlined, AccessTimeRounded, CheckCircleOutlineRounded, SpeedRounded, ConfirmationNumberOutlined, WarningAmberRounded } from "@mui/icons-material";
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
import { ProjectEditor } from "./ProjectEditor";
import { GridTable, RecordDrawer, SelectionDrawer, TaskProgress, TitleCell } from "./Records";
import { advanceClock, attachSignals, pendingByConsultant, detailTasks, followLink, recordKey, measuredSla, slaLabel, type Explore, categoryMatrix, categoryOf, statusOf, includesPerson, mondayCsv, projectOptions, csv, formatDate, groups, months, matchesRecord, taskFilters, taskLinkRows, results, scopes, selectPortfolio, short, type Data, type Filter, type Project, type Task, type Ticket } from "./portfolio";

const adjustmentTab = 6;
const tabs = [[0, "Visão geral"], [10,"Projetos"], [5,"Resultados"], [7, "Plano de ação"], [8, "Entregas"], [1, "Atendimentos"], [adjustmentTab, "Adequações e melhorias"],
  [2, "Consultores"], [3, "Tarefas"], [4, "Riscos e qualidade"], [9, "Estabilização"]] as const;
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
  const [retry,setRetry]=useState(0);
  const [offline,setOffline]=useState(false);
  const refresh=()=>setRetry(n=>n+1);
  useEffect(()=>{
    const controller = new AbortController();
    const {signal}=controller;
    let timer:number|undefined;
    let after="";
    let previous="";
    let ready=false;
    let reconnect=false;
    setLoading(true);
    setError("");
    async function watch(){
      if(signal.aborted || (ready && document.hidden))return;
      let delay=750;
      try{
        // Uma única espera por tela. A revisão é capturada antes da leitura para
        // não perder uma conclusão de sincronização durante a consulta.
        const pulse=await api.get<{revision:string}>("/implementation/changes",{signal,params:{after},timeout:30000});
        const revision=pulse.data.revision;
        const status=(await api.get<Monitoring>("/implementation/monitoring",{signal})).data;
        const marker=JSON.stringify([revision,status.movidesk,status.azure,status.issues,status.plan?.revision,status.portfolioRevision,status.today]);
        if(marker!==previous || reconnect){
          const res=await api.get<Data>("/implementation",{signal});
          if(signal.aborted)return;
          if(ready && res.data.receivesAlerts !== undefined)window.dispatchEvent(new Event("hub:implementation-refresh"));
          setData({...attachSignals(res.data),monitoring:status});
          setLoadedKey(location.key);
          previous=marker;
          ready=true;
        }else if(!signal.aborted && status.asOf){
          // Atualiza os vencimentos mesmo nos ciclos sem alterações no Azure.
          const asOf=status.asOf;
          setData(current=>current && advanceClock(current,asOf));
        }
        if(signal.aborted)return;
        after=revision;
        reconnect=false;
        setOffline(false);
      } catch(e){
        if(signal.aborted)return;
        const status=(e as {response?:{status:number}}).response?.status;
        if(!ready || status===401 || status===403){
          setData(undefined);
          setError(getApiErrorMessage(e,"Não foi possível carregar os projetos."));
          return;
        }
        setOffline(true);
        reconnect=true;
        after="";
        delay=5000;
      } finally { if(!signal.aborted)setLoading(false); }
      if(!signal.aborted && !document.hidden)timer=window.setTimeout(watch,delay);
    }
    const resume=()=>{if(!document.hidden) setRetry(n=>n+1);};
    document.addEventListener("visibilitychange",resume);
    void watch();
    return ()=>{controller.abort();window.clearTimeout(timer);document.removeEventListener("visibilitychange",resume);};
  },[location.key,retry,user?.id]);
  if (!user) return null;
  if (error) return <ContentState kind="error" title="Central de Implantação" description={error} onRetry={refresh} />;
  if (!data || loadedKey !== location.key) return <ContentState kind="loading" title="Carregando projetos" minHeight={360} />;
  return <Workspace key={user.id+":"+location.key} data={data} busy={loading} refresh={refresh} offline={offline} user={user.id}
    canConfigure={canConfigureImplementation(user)} admin={user.role === "ADMIN"} canEdit={user.role === "ADMIN" || (!!user.permissions?.includes("implementation-lead") && !user.permissions.includes("implementation-consultant"))} />;
}

function Workspace({ data, busy, offline, refresh, user, admin, canConfigure, canEdit }: {
  data: Data; busy: boolean; offline:boolean; refresh: () => void; user: number; admin: boolean; canConfigure: boolean; canEdit: boolean;
}) {
  const location = useLocation();
  const initial = { includePrevious:false, creator: 0, client: "", person: 0, scope: scopes[0], phase: "implementation", from: data.today.slice(0, 8) + "01", to: data.today };
  const [filters, setFilters] = useState<Filter>(initial);
  const previousDay = useRef(data.today);
  useEffect(() => {
    const prior=previousDay.current;
    previousDay.current=data.today;
    if (prior===data.today) return;
    setFilters(current=>current.to===prior && current.from===prior.slice(0,8)+"01"
      ? {...current,from:data.today.slice(0,8)+"01",to:data.today} : current);
  },[data.today]);
  const [tab, setTab] = useState(location.hash.startsWith("#section-")?5:0);
  useEffect(()=>{
    if(location.hash.startsWith("#section-")){
      let id: string;
      try { id=decodeURIComponent(location.hash.slice(1)); } catch { return; }
      requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"center"}));
    }
  },[location.hash]);
  const [group, setGroup] = useState("Todos");
  const [query, setQuery] = useState("");
  const adjustmentsOnly = tab === adjustmentTab;
  const [nature, setNature] = useState("Todas");
  const [category, setCategory] = useState("");
  const [ticketStatus, setTicketStatus] = useState("");
  const [linkFilter, setLinkFilter] = useState("Todas");
  const [activeOnly, setActiveOnly] = useState(false);
  const [taskType, setTaskType] = useState("");
  const [draft, setDraft] = useState<{editor: Project | "new"; data:Data} | null>(null);
  const setEditor=(editor:Project | "new" | null)=>setDraft(editor?{editor,data}:null);
  const [subset,setSubset] = useState<{title:string; keys:string[]} | null>(null);
  const [batch,setBatch] = useState<{title: string; keys: string[]} | null>(null);
  const [path, setPath] = useState<string[]>([]);
  const setRecord = (item:Ticket | Task | null) => setPath(item ? [recordKey(item)] : []);
  const records = useMemo(() => detailTasks(data), [data]);
  const [unavailable, setUnavailable] = useState(false);
  const [openedAlert, setOpenedAlert] = useState("");
  useEffect(() => {
    if (busy || openedAlert === location.key) return;
    const query = new URLSearchParams(location.search);
    if (query.has("resumo")) {
      setTab(0); setBatch(null); setRecord(null); setOpenedAlert(location.key);
      return;
    }
    const client = query.get("cliente");
    const phase = query.get("fase")==="production" && data.production ? "production":"implementation";
    if (client) {
      const allowed = projectOptions(data,phase).some(p=>p.client===client);
      setUnavailable(!allowed);
      setOpenedAlert(location.key);
      if (!allowed) return;
      setFilters(f=>({...f,client,phase}));
      setTab(1);
    }
    const type = query.has("ticket") ? "ticket" : "task";
    const id = Number(query.get(type));
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const target = (type === "ticket" ? data.tickets : records).find(r => r.id === id && (!client || r.client===client) && (!query.has("fase") || r.phase===phase));
    setOpenedAlert(location.key);
    setUnavailable(!target);
    setBatch(null); setRecord(target || null);
    if (target) {
      setFilters(f=>({...f,client:target.client,phase:target.phase,from:target.created && target.created < f.from?target.created:f.from}));
      setTab(type==="ticket"?1:3);
    }
  }, [data, busy, location.key, location.search, openedAlert, records]);

  const { config, today, users } = data;
  const options = projectOptions(data, filters.phase);
  const creatorsInScope=new Set(data.tickets.filter(t=>t.phase===filters.phase).flatMap(t=>t.creators??[]));
  const pending = pendingByConsultant(data,filters);
  const people = users.filter(u => options.some(p => includesPerson(p, u)) || creatorsInScope.has(u.id) || pending.has(u.id));
  const names = (ids: number[]) => people.filter(u => ids.includes(u.id)).map(u => u.name).join(", ");
  const valid = !!filters.from && !!filters.to && filters.from >= "2026-01-01" && filters.from <= filters.to && filters.to <= today;
  const clearSearch = () => {
    setSubset(null);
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
    if (patch.phase && patch.phase !== filters.phase && (tab === 7 || tab === 9 || tab === 10)) setTab(0);
    setFilters({ ...filters, ...patch });
    clearSearch();
  };
  const view = selectPortfolio(data, filters, user);
  const { tickets, tasks, backlog, solved, opened } = view;
  const report = monitor(data,view,filters);
  const summaries = report.projects.map(s=>({...s,atRisk:s.level==="Crítico" || s.level==="Atenção"}));
  const index = useMemo(() => new Map([...data.tickets, ...records].map(item => [recordKey(item), item])), [data, records]);
  const explore: Explore = (title, items) => {
    setBatch(items.length === 1 ? null : { title, keys: items.map(recordKey) });
    setRecord(items.length === 1 ? items[0] : null);
  };
  const openTask = (t:Ticket,id:number)=>{
    const task = t.taskLinks.length===1 && records.find(item=>item.client===t.client && item.phase===t.phase && item.id===id);
    setPath(task ? [recordKey(t),recordKey(task)] : [recordKey(t)]);
  };
  const trail = path.flatMap(key => index.get(key) ?? []);
  const record = trail.at(-1);
  const openRecord = (r: Task | Ticket) => setRecord(r);
  const panel = <ProjectMonitor key={JSON.stringify([tab,filters.includePrevious,filters.phase,filters.client,filters.person,filters.creator,filters.scope,filters.from,filters.to])}
    {...{report,data,view,user,canEdit,refresh,tab,filters,records}} open={openRecord} explore={explore}
    navigate={(value,client)=>{update({client:client || ""});setTab(value);}} />;
  const score = results(solved);
  const active = summaries.filter(s => !s.p.pending && !s.p.live && (!s.p.start || s.p.start <= today));
  const flagged = summaries.filter(s => s.atRisk);
  const monthly = valid ? months(filters.from, filters.to, opened, solved) : [];
  const pinned = subset?.keys.flatMap(key=>index.get(key)??[]);
  const periodRows = group==="Abertos no período" ? opened : ["Resolvidos","SLA fora do prazo","Com tempo medido"].includes(group) ? solved : null;
  const selectedIds = periodRows && pinned ? new Set(periodRows.map(recordKey)) : null;
  const source = pinned && tab === 1
    ? pinned.filter((t): t is Ticket=>"subject" in t && (!selectedIds || selectedIds.has(recordKey(t))))
    : adjustmentsOnly ? view.adjustments : periodRows ?? tickets;
  const matrix = categoryMatrix(tickets);
  const sourceMatrix = categoryMatrix(source);
  const statuses = sourceMatrix.statuses;
  const activeStatus = statuses.includes(ticketStatus) ? ticketStatus : "";
  const candidates = source.filter(t => (nature === "Todas" || t.adjustment === nature)
    && (!category || categoryOf(t) === category) && (!activeStatus || statusOf(t) === activeStatus) && matchesRecord(t, query));
  const rows = candidates.filter(t => groups[group](t) && taskFilters[linkFilter](t));
  const taskSource = pinned && tab === 3 ? pinned.filter((t): t is Task=>"title" in t) : tasks;
  const work = taskSource.filter(t => (!activeOnly || t.active) && (!taskType || t.type === taskType) && matchesRecord(t, query));
  const inspect = (name: string, patch?: Pick<Filter, "client">) => {
    const base = name === "Abertos no período" ? opened :
      ["Resolvidos", "Com tempo medido"].includes(name) ? solved : tickets;
    explore(patch ? name + " · " + short(patch.client) : name,
      base.filter(t => (!patch || t.client === patch.client) && groups[name](t)));
  };
  function drill(category: string, status: string) {
    explore([category, status].filter(Boolean).join(" · ") || "Todos os atendimentos",
      tickets.filter(t => (!category || categoryOf(t) === category) && (!status || statusOf(t) === status)));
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
    const exported = tab === 1 || adjustmentsOnly ? rows : [...new Set([...tickets,...solved])];
    const linkedIds = new Set(exported.flatMap(t => t.tasks));
    const selectedIds = new Set(exported.map(t => t.id));
    const exportedTasks = tab === 3 ? work : tab === 1 || adjustmentsOnly ? data.tasks.filter(t => linkedIds.has(t.id)) : tasks;
    const lines = [
      ["SIMER", filters.phase === "production" ? "Pós-virada" : "Implantação", filters.scope, filters.from, filters.to, "Consulta", data.asOf],
      ["Projeto", "Etapa", "Líder", "Consultores", "Previsão", "Virada", "Progresso (%)", "Alertas"],
      ...summaries.map(({ p, reasons }) => [p.client, p.stage, p.lead && names([p.lead]), users.filter(m=>p.consultants.includes(m.id)||m.rosterProjects?.includes(p.client)).map(m=>m.name).join(", "), p.forecast, p.live, p.progress, reasons.join(", ")]),
      ...(tab===10 && summaries.some(s=>s.p.journey) ? [
        [], ["Projeto", "Fase", "Responsável", "Data prevista", "Conclusão", "Situação"],
        ...summaries.flatMap(({p})=>(p.journey?.steps ?? []).map(s=>[p.client,s.phase,s.owner,s.due,s.done,s.status])),
      ] : []),
      [], ["Categoria", ...matrix.statuses, "Total"],
      ...matrix.rows.map(r => [r.category, ...r.cells, r.total]),
      ["Total", ...matrix.totals, matrix.total],
      [], ["Mês", "Abertos no mês", "Resolvidos", "SLA", "Cobertura", "Média"],
      ...monthly.map(m => [m.month, m.opened, m.solved, m.sla, m.coverage, m.average]),
      [], ["Ticket", "Cliente", "Organização de origem", "Assunto", "Criado por", "Responsável", "Equipe", "Status", "Categoria", "Natureza", "Abertura", "Solução", "SLA", "Critério do SLA", "Vencido", "Dados incompletos"],
      ...exported.map(t => [t.id, t.client, t.sourceClient || t.client, t.subject, t.createdBy, t.owner, t.squad, t.status, t.category, t.adjustment, t.created, t.completed, slaLabel(t), t.slaReason, t.overdue ? "Sim" : "", t.missing.join(", ")]),
      [], ...taskLinkRows(exported),
      [], ["Task", "Tipo", "Cliente", "Título", "Responsável", "Situação", "Versão", "Escopo de entrega", "Tickets"],
      ...exportedTasks.map(t => [t.id, t.type, t.client, t.title, t.owner, t.state, t.version, t.deliveryScope, t.linked.filter(id => tab === 3 || selectedIds.has(id)).join(", ")]),
    ];
    saveCsv(csv(lines), "implantacao-simer");
  }
  const riskTable = () => <GridTable labels={["Projeto", "Etapa", "Previsão / virada", "Progresso", "Abertos", "Tasks ativas", "Situação", "Projeto e equipe"]}
    rows={flagged.map(({ p, rows: pending, pending: items, atRisk, reasons }) => ({ id: p.client, cells: [
      <Button key="client" size="small" sx={{ textAlign: "left", whiteSpace: "normal", minWidth: 110, maxWidth: 230, justifyContent: "start", overflowWrap: "anywhere" }} title={p.client} onClick={() => inspect("Todos", { client: p.client })}>{short(p.client)}</Button>,
      p.live ? "Produção" : p.stage, formatDate(p.live || p.forecast),
      p.progress === null ? "—" : <Stack key="progress" direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <LinearProgress sx={{ width: 64 }} variant="determinate" value={p.progress} /> <span>{p.progress}%</span>
      </Stack>,
      <Button key="open" size="small" onClick={() => inspect("Em aberto", { client: p.client })}>{pending.length}</Button>,
      <Button key="tasks" size="small" onClick={() => explore("Tarefas ativas · " + short(p.client), items)}>{items.length}</Button>,
      <Chip key="risk" sx={{ maxWidth: 215, height: "auto", "& .MuiChip-label": { py: .5, whiteSpace: "normal" } }} size="small" variant="outlined" color={atRisk ? "warning" : "default"} label={p.productionOnly ? "Produção" : p.pending ? "A confirmar" : p.live ? (filters.phase === "production" ? "Produção" : "Histórico") : reasons.join(" · ") || (p.forecast ? "Sem alerta" : "Sem previsão")} />,
      <Stack key="team" sx={{ maxWidth: 320, whiteSpace: "normal", minWidth: 160 }}>
        {canEdit && !p.productionOnly && <Button size="small" disabled={busy} sx={{ alignSelf: "start" }} onClick={() => setEditor(p)}>Editar projeto</Button>}
        <Typography variant="caption">{p.lead ? names([p.lead]) || "Líder inativo" : "Sem líder"} · {users.filter(u=>p.consultants.includes(u.id)||u.rosterProjects?.includes(p.client)).map(u=>u.name).join(", ") || "Sem consultores"}</Typography>
        {p.blocker && <Typography variant="body2" color="warning.main" sx={{ overflowWrap: "anywhere" }}>{p.blocker}</Typography>}
        {p.notes && <Typography variant="caption" sx={{ overflowWrap: "anywhere" }}>{p.notes}</Typography>}
      </Stack>,
    ] }))} />;
  const partial = !people.length;
  const mapping = "Mapeamento parcial. Confira as equipes do Movidesk e os usuários vinculados antes de avaliar a participação individual.";
  const solvedCard = { accent:colors.green, title: "Resolvidos", value: solved.length, subtitle: "No período", info: "Atendimentos com solução no período, independentemente da abertura.", onClick: () => inspect("Resolvidos") };
  const slaCard = { title: "SLA de solução", value: score.sla, subtitle: score.coverage, info: "Soluções no prazo entre as que têm resolução e vencimento. Adequação, Solicitação e Solicitação de serviço ficam fora do cálculo.", progress: score.percent ?? undefined, onClick: () => explore(score.measured ? "SLA de solução · medições" : "Soluções sem medição", score.measured ? solved.filter(measuredSla) : solved) };
  const cards = [
    filters.phase === "production"
      ? { title: "Em produção", value: summaries.length, subtitle: "Após a virada", info: "Clientes da carteira de produção selecionada.", onClick: () => setTab(5) }
      : { title: "Em implantação", value: active.length, subtitle: flagged.length ? `${flagged.length} em risco` : "Projetos ativos", info: "Projetos iniciados sem entrada efetiva em produção. Selecione para consultar os riscos.", accent: flagged.length ? colors.warning : colors.green, onClick: () => setTab(4) },
    { title: "Em aberto", value: backlog.length, subtitle: filters.includePrevious?"Inclui anteriores":"Do período", info: "Atendimentos do recorte que continuam abertos hoje.", accent: colors.info, onClick: () => inspect("Em aberto") },
    solvedCard,
    slaCard,
    { title: "Críticos", value: backlog.filter(groups["Críticos"]).length, subtitle:"Ainda em aberto", info: "Atendimentos em aberto com urgência crítica.", accent: colors.error, onClick: () => inspect("Críticos") },
    { title: "Vencidos", value: backlog.filter(groups.Vencidos).length, subtitle: "Exclui SLA pausado", info: "Chamados abertos que ultrapassaram o prazo de solução.", accent: colors.warning, onClick: () => inspect("Vencidos") },
    { title: "Com o Suporte", value: backlog.filter(groups["Com o Suporte"]).length, subtitle: "Equipe atual", info: "Atendimentos abertos em uma equipe de Suporte.", accent: colors.cyan, onClick: () => inspect("Com o Suporte") },
    { title: "Desenvolvimento", value: backlog.filter(groups["Com Desenvolvimento"]).length, subtitle: "Com tarefa ativa", info: "Atendimentos em aberto com tarefa ativa vinculada.", accent: colors.purple, onClick: () => inspect("Com Desenvolvimento") },
  ];
  return <Stack sx={{ minWidth: 0, width: "100%", gap: 1.75, containerType: "inline-size", "& > :first-of-type": { mb: 0 } }}>
    <ImplementationHeader localAuthor={tab===1||adjustmentsOnly} {...{ filters, options, people, data, canConfigure, canEdit, busy, valid, update, refresh, download }}
      reset={() => update(initial)} edit={action=>{if(action==="new"){update(valid?{...initial,from:filters.from,to:filters.to}:initial);setTab(10);}setEditor(action);}} />
    <SourceHealth data={data} offline={offline} />
    {data.receivesAlerts===false && tab===10 && <Alert severity="info">Sua conta não recebe os avisos exclusivos. Confira o destinatário em Configurações → Central de Implantação.</Alert>}
    {busy && <LinearProgress />}
    {unavailable && <Alert severity="info" onClose={() => setUnavailable(false)}>O registro selecionado não está mais disponível na sua carteira.</Alert>}
    {!config.projects.length ? <Alert severity="info">Nenhum projeto vinculado ao seu usuário. A administração pode adicionar seu nome em Editar projeto.</Alert>
      : !valid ? <Alert severity="warning">Selecione um período válido entre 01/01/2026 e hoje.</Alert> : <>
      <Box sx={{ borderBottom: 1, borderColor: "divider", minWidth: 0 }}>
        <Tabs aria-label="Seções da Central de Implantação" value={tab} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile
          sx={{ "& .MuiTab-root": { px: 1.6, minWidth: 0, textTransform: "none", whiteSpace: "nowrap", maxWidth: "none" } }}
          onChange={(_, value) => {
            if (value === 9 && filters.phase !== "production") update({phase:"production",client:"",person:0,creator:0});
            if ((value === 7 || value === 10) && filters.phase !== "implementation") update({phase:"implementation",client:"",person:0,creator:0});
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
        {data.signals && filters.phase==="implementation" && <Today {...{data,filters,explore,user,view,report}}
          key={JSON.stringify([user,filters.phase,filters.scope,filters.client,filters.person,filters.creator])}
          />}
        <KpiGrid sx={metrics}>
          {cards.map(card => <KpiCard key={card.title} density="compact" {...card} />)}
        </KpiGrid>
        {panel}
        <ExecutiveSection compact title="Atendimentos por categoria e status" icon={<BarChartRounded />} accent={colors.green}
          subtitle={`${matrix.total} ${matrix.total === 1 ? "ticket único" : "tickets únicos"} · Selecione uma quantidade para abrir a lista.`}
          action={<SectionInfo title="Tickets pela data de abertura. Em Mais filtros, inclua também as pendências anteriores ao intervalo." />}>
          <GridTable numericSummary labels={["Categoria", ...matrix.statuses, "Total"]} rows={matrix.total ? [
            ...matrix.rows.map(r => ({ id: "cat-" + r.category, cells: [r.category,
              ...r.cells.map((n,i) => count(n, r.category, matrix.statuses[i])), count(r.total, r.category, "")] })),
            { id: "total", cells: ["Total", ...matrix.totals.map((n,i) => count(n, "", matrix.statuses[i])), count(matrix.total, "", "")] },
          ] : []} />
        </ExecutiveSection>
      </>}
      {tab===10 && <ExecutiveSection compact title="Carteira de projetos" icon={<FolderOpenRounded />}
        subtitle="O cronograma acompanha o projeto inteiro. Os atendimentos e as tarefas seguem os filtros acima."
        action={<Chip size="small" label={summaries.length+" projetos"} />}>
        <ProjectCards projects={summaries}
          extra={p=>data.signals && !p.productionOnly && <ProjectHistory
            {...{p,data,report,view,explore,canEdit,refresh}}/>} today={today} canEdit={canEdit} canView={canConfigure}
          plan={data.monitoring?.plan ? client=>{update({client});setTab(7);} : undefined}
          stabilize={data.production ? client=>{update({client,phase:"production",person:0,creator:0});setTab(9);} : undefined}
          edit={setEditor} explore={explore} inspect={client=>inspect("Em aberto",{client})} name={id=>names([id])}/>
      </ExecutiveSection>}
      {adjustmentsOnly && <KpiGrid sx={metrics}>
        {[
          ["Com tarefa", "Ao menos um vínculo", colors.info],
          ["Sem tarefa", "Sem vínculo identificado", colors.warning],
          ["Em andamento", "Há tarefa ativa", colors.cyan],
          ["Todas concluídas", "Nenhuma tarefa pendente", colors.green],
        ].map(([key, subtitle, accent]) => <KpiCard key={key} title={key} subtitle={subtitle} density="compact" accent={accent}
          value={candidates.filter(taskFilters[key]).length} active={linkFilter === key}
          info="Cada atendimento conta uma vez. Use Mais filtros para incluir pendências anteriores. Evoluções sem natureza definida ficam em A classificar."
          onClick={() => explore(key, candidates.filter(taskFilters[key]))} />)}
      </KpiGrid>}
      {subset && <Alert severity="info" action={<Button onClick={clearSearch}>Limpar seleção</Button>}>
        Seleção do indicador · {subset.title} · {pinned?.length} registros
      </Alert>}
      {(tab === 1 || adjustmentsOnly || tab === 3) && <Paper variant="outlined" sx={{ ...row, p: 1.75, borderRadius: "var(--hub-radius-lg)",
        "& .MuiTextField-root": { minWidth: 0, flex: "1 1 160px" }, "& .MuiTextField-root:first-of-type": { flex: "2 1 260px" } }}>
        <TextField size="small" label="Buscar" placeholder="ID, cliente, autor, título ou versão" value={query} onChange={e => setQuery(e.target.value)} sx={{ flex: 1, minWidth: 245 }} />
        {adjustmentsOnly ? <TextField select size="small" label="Natureza" value={nature} sx={{ minWidth: 160 }} onChange={e => setNature(e.target.value)}>
          {["Todas", "Adequação", "Melhoria", "A classificar"].map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField> : tab === 1 ? <TextField select size="small" label="Atendimentos" value={group} sx={{ minWidth: 190 }} onChange={e => {setGroup(e.target.value);setCategory("");setTicketStatus("");}}>
          {Object.keys(groups).map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField> : <TextField select size="small" label="Tipo de tarefa" value={taskType || "*"} sx={{ minWidth: 180 }} onChange={e => setTaskType(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todos</MenuItem>{["Correção Clientes", "Evolução", "APOIO"].map(k => <MenuItem key={k} value={k}>{k}</MenuItem>)}
        </TextField>}
        {tab === 3 && <TextField select size="small" label="Atividade" value={activeOnly ? "active" : "all"}
          onChange={e=>setActiveOnly(e.target.value==="active")}><MenuItem value="all">Todas</MenuItem><MenuItem value="active">Somente ativas</MenuItem></TextField>}
        {tab !== 3 && !subset && <TextField select size="small" label="Aberto por (Opened By)" value={filters.creator||0}
          onChange={e=>setFilters({...filters,creator:Number(e.target.value),person:0})}>
          <MenuItem value={0}>Todos os autores</MenuItem>
          {people.map(m=><MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}
        </TextField>}
        {tab === 1 && <TextField select size="small" label="Categoria" value={category || "*"} sx={{ minWidth: 150 }}
          onChange={e => setCategory(e.target.value === "*" ? "" : e.target.value)}>
          <MenuItem value="*">Todas</MenuItem>{sourceMatrix.rows.map(r => <MenuItem key={r.category} value={r.category}>{r.category}</MenuItem>)}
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
      {(tab === 1 || adjustmentsOnly) && <GridTable labels={["Ticket e assunto", "Movidesk", "Tarefa e status", "Responsável / Equipe", "Abertura", "Prazo"]}
        rows={rows.map(t => ({ id: t.id, open: () => openRecord(t), cells: [<TitleCell key="ticket" record={t} select={setRecord} />,
          <Stack key="status" spacing={.4} sx={{ alignItems: "start" }}>
            <Chip size="small" variant="outlined" color={t.solved ? "success" : t.paused ? "warning" : t.open ? "info" : "default"} label={t.status || "Sem status"} />
            <Typography variant="caption" color={t.critical ? "error.main" : "text.secondary"}>{[t.adjustment || t.category, t.urgency].filter(Boolean).join(" · ")}</Typography></Stack>,
          <TaskProgress key="task" ticket={t} select={openTask} />,
          <Stack key="owner" sx={{ minWidth: 140, maxWidth: 220, whiteSpace: "normal" }}><Typography variant="body2">{t.owner || "—"}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 220, whiteSpace: "normal" }}>{t.squad}</Typography></Stack>,
          formatDate(t.created), t.overdue ? <Chip key="due" size="small" color="error" label="Vencido" /> : t.solved ? slaLabel(t) : t.open && t.paused ? "Pausado" : t.due ? new Date(t.due).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—",
        ] }))} />}
      {tab === 2 && data.signals && filters.phase==="implementation" && <Capacity {...{data,report,view,filters,explore,people}}/>}
      {tab === 2 && <ExecutiveSection compact title="Participação dos consultores" icon={<GroupsOutlined />}
        subtitle={"Criados de "+formatDate(filters.from)+" a "+formatDate(filters.to)+" pelo autor da abertura. Participações também incluem ações e atribuições."}>
        {partial && <Alert severity="info" sx={{ mb: 1 }} action={canConfigure ? <Button component={Link} to="/configuracoes#implantacao">Configurar equipe</Button> : undefined}>{mapping}</Alert>}
        {!!pending.size && <Alert severity="info" sx={{mb:1}}>Os atendimentos da SIAGRI sem cliente aparecem na coluna “Sem vínculo”. Selecione a quantidade para revisar. Eles entram nos indicadores após a vinculação.</Alert>}
        <GridTable numericSummary labels={["Consultor", "Criados no período", ...(pending.size?["Sem vínculo"]:[]), "Participações", "Em aberto como responsável", "Críticos", "Resolvidos", "SLA", "Média de solução"]}
          rows={people.filter(m => (!filters.creator || m.id===filters.creator) && (summaries.some(({ p }) => includesPerson(p, m)) || tickets.some(t=>t.creators?.includes(m.id)) || pending.has(m.id))).map(m => {
            const toReview=pending.get(m.id);
            const authored=opened.filter(t=>t.creators?.includes(m.id));
            const involved = (t: Ticket) => t.participants.includes(m.id);
            const done = solved.filter(involved);
            const stats = results(done);
            const contributions = tickets.filter(involved);
            const cell = (label: string, items: Ticket[], value: string | number = items.length) =>
              <Button key={label} aria-label={label + " · " + m.name + " · " + value} disabled={!items.length}
                onClick={() => explore(label + " · " + m.name, items)}>{value}</Button>;
            return { id: m.id, cells: [<Button key="person" sx={{ maxWidth: 260, textAlign: "left", whiteSpace: "normal", minWidth: 175 }}
              onClick={() => explore(m.name, [...new Set([...authored, ...contributions, ...done])])}>{m.name}</Button>,
              cell("Criados", authored),
              ...(pending.size?[toReview?<MatrixReview key="pending" refresh={refresh} pending={{name:m.name,ids:toReview}}/>:"—"]:[]),
              cell("Participações", contributions),
              cell("Em aberto como responsável", backlog.filter(t => t.assigned.includes(m.id))),
              cell("Críticos", backlog.filter(t => t.critical && involved(t))), cell("Resolvidos", done),
              cell("SLA", stats.measured ? done.filter(measuredSla) : done, stats.sla),
              cell("Tempo médio", done.filter(groups["Com tempo medido"]), stats.average)] };
          })} />
      </ExecutiveSection>}
      {tab === 3 && <GridTable labels={["Tarefa e título", "Tipo", "Status", "Responsável", "Abertura", "Versão", "Escopo de entrega", "Tickets"]}
        rows={work.map(t => ({ id: t.client+":"+t.id, open: () => openRecord(t), cells: [<TitleCell key="task" record={t} select={openRecord} />, t.type,
          <Chip key="state" size="small" variant="outlined" color={t.blocked ? "error" : t.active ? "info" : t.completed ? "success" : "default"} label={t.state || "Sem status"} />,
          <Typography key="owner" variant="body2" sx={{ minWidth: 130, maxWidth: 220, whiteSpace: "normal" }}>{t.owner || "—"}</Typography>,
          formatDate(t.created), t.version, t.deliveryScope||"—", t.linked.length ?
            <Button key="links" onClick={()=>explore("Atendimentos · #"+t.id,
              data.tickets.filter(ticket=>ticket.client===t.client && t.linked.includes(ticket.id)))}>{t.linked.length}</Button> : 0] }))} />}
      {tab === 4 && data.signals && <Diagnostics {...{data,report,view,filters,explore,refresh,people}}/>}
      {tab === 4 && <ExecutiveSection compact title="Projetos em risco" accent={colors.warning} icon={<WarningAmberRounded />}
        action={<Chip size="small" label={flagged.length} color={flagged.length ? "warning" : "default"} />}
        subtitle="Alertas de prazo, chamados críticos, impedimentos e tarefas bloqueadas.">
        <Stack spacing={1.5}>
          {riskTable()}
        <Box sx={row}>{["Críticos", "Vencidos", "Dados incompletos"].map(k => <Button variant="outlined" key={k} onClick={() => inspect(k)}>{k} · {tickets.filter(groups[k]).length}</Button>)}</Box>
        <Typography variant="body2">Verificamos responsável e categoria. Nos finalizados, verificamos também causa e data de solução.</Typography>
        {tasks.filter(t => t.blocked).map(t => <Alert severity="warning" key={t.client+":"+t.id} action={<Button onClick={() => openRecord(t)}>Abrir</Button>}>Tarefa bloqueada · #{t.id} · {t.title}</Alert>)}
        </Stack>
      </ExecutiveSection>}
      {tab === 5 && <Stack spacing={1.75}>
        <Box sx={row}>
          <Typography variant="h6" sx={{ mr: "auto" }}>Resultados do período</Typography>
          <Button size="small" onClick={() => update({ from: today.slice(0,8) + "01", to: today })}>Este mês</Button>
          <Button size="small" onClick={()=>update({from:today.slice(0,4)+"-01-01",to:today})}>Este ano</Button>
        </Box>
        <KpiGrid sx={metrics}>
          <KpiCard icon={<ConfirmationNumberOutlined />} onClick={()=>inspect("Abertos no período")} title="Aberturas" value={opened.length} subtitle="No período" accent={colors.info} info="Tickets criados no período selecionado." />
          <KpiCard icon={<CheckCircleOutlineRounded />} {...solvedCard} />
          <KpiCard icon={<AccessTimeRounded />} onClick={()=>inspect("Com tempo medido")} title="Tempo médio" value={score.average} subtitle={score.timed===1?"1 medição":`${score.timed} medições`} accent={colors.cyan} info="Tempo corrido entre a abertura e a solução ou o fechamento." />
          <KpiCard icon={<SpeedRounded />} accent={score.percent===null?colors.info:score.percent>=97?colors.green:colors.warning} {...slaCard} />
        </KpiGrid>
        <ResultCharts view={view} from={filters.from} to={filters.to} rows={monthly}
          earlier={!!filters.includePrevious} explore={explore} />

        {panel}
      </Stack>}
    </>}
    {draft && <ProjectEditor initialRevision={draft.data.config.revision} users={draft.data.users.filter(u => u.id > 0)} selected={draft.editor} admin={admin} today={today} canEdit={canEdit} close={() => setEditor(null)} saved={refresh} />}
    {batch && <SelectionDrawer title={batch.title} visible={!record}
      showTable={items=>{
        if (!items.length) return;
        clearSearch();
        setSubset({title:batch.title,keys:items.map(recordKey)});
        setBatch(null);
        setTab("subject" in items[0]?1:3);
      }}
      items={batch.keys.flatMap(key => index.get(key) ?? [])} close={() => setBatch(null)} select={setRecord} />}
    {record && <RecordDrawer trail={trail} fromList={!!batch}
      back={() => setPath(trail.slice(0,-1).map(recordKey))}
      close={() => { setBatch(null); setPath([]); }}
      select={next => setPath(followLink(trail.map(recordKey),next))}
      users={users} tasks={records} tickets={data.tickets} />}
  </Stack>;
}

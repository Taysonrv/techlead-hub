import { HubToast } from "../components/HubToast";
import { useMemo, useState } from "react";
import { Alert, Autocomplete, Box, Button, Dialog, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ChevronLeftRounded, ChevronRightRounded, ContentCopyOutlined, FileDownloadOutlined, PresentToAllOutlined, RefreshRounded } from "@mui/icons-material";
import { useFilters } from "../context/FiltersContext";
import { useTicketSnapshot } from "../hooks/useTicketSnapshot";
import { portfolioLabels } from "../utils/portfolio";
import { buildTeamResults, localDateKey, ownerName, periodLabels, teamPeriodRange, type TeamPeriod } from "../utils/teamResultsAnalytics";
import { PageHeader } from "../components/PageHeader";
import { PortfolioFilter } from "../components/PortfolioFilter";
import { ContentState } from "../components/ContentState";
import { ClientDeliveryInsights } from "../components/ClientDeliveryInsights";
import { Overview } from "./team/Overview";
import { PortfolioAnalysis, Quality, TeamAnalysis } from "./team/Analysis";
import { Details, type Detail } from "./team/Details";
import { interval, pct, type Ticket } from "./team/shared";
import "./team/layout.css";

const chapters = ["Resumo", "Qualidade", "Equipe", "Carteira", "Entregas"];
const options = (items: string[]) => [...new Set(items)].sort((a,b) => a.localeCompare(b,"pt-BR"));
const clientName = (t: Ticket) => t.client?.trim() || "Sem cliente informado";
const wrap = { flexWrap: "wrap", alignItems: "center", gap: 1 } as const;

export default function TeamResults() {
  const { portfolio } = useFilters();
  const snapshot = useTicketSnapshot<Ticket>(portfolio);
  const [frozen, freeze] = useState<typeof snapshot | null>(null);
  const { data, updatedAt, checkedAt, error, loading } = frozen ?? snapshot;
  const [period, setPeriod] = useState<TeamPeriod>("week");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [owner, setOwner] = useState<string | null>(null);
  const [client, setClient] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notice, notify] = useState("");
  const [chapter, step] = useState(0);
  const [pair, compareOwners] = useState<string[]>([]);
  const time = useMemo(() => updatedAt ?? new Date(checkedAt), [updatedAt, checkedAt]);
  const range = useMemo(() => teamPeriodRange(period, from, to, new Date(checkedAt)), [period, from, to, checkedAt]);
  const tickets = useMemo(() => (data ?? []).filter(t => t.isWithSimer === true && t.ticketType === 2), [data]);
  const clients = useMemo(() => options(tickets.map(clientName)), [tickets]);
  const owners = useMemo(() => options(tickets.map(ownerName)), [tickets]);
  const scope = useMemo(() => tickets.filter(t => (!owner || ownerName(t) === owner) && (!client || clientName(t) === client)), [tickets, client, owner]);
  const results = useMemo(() => range && scope.length ? buildTeamResults(scope, range.start, range.end, period) : null, [range, scope, period]);
  const context = [portfolioLabels[portfolio], range && interval(range.start, range.end), owner, client].filter(Boolean).join(" · ");
  const readAt = time.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const compare = results && interval(results.comparison.previousStart, results.comparison.previousEnd);
  const partial = range && localDateKey(range.end) === localDateKey(new Date(checkedAt));
  function clearPeople() {
    compareOwners([]);
    setOwner(null);
    setClient(null);
    setDetail(null);
  }
  function reset() {
    clearPeople();
    setPeriod("week");
    setFrom("");
    setTo("");
  }
  async function copy() {
    if (!results) return;
    const { opened, resolved, pendingOpened, backlog, stopped, comparison, responseSla, solutionSla, csat } = results;
    try {
      await navigator.clipboard.writeText([
        "Resultados da Equipe · " + context,
        "Consulta em " + readAt + " (Brasília)" + (partial ? " · dia em andamento" : "") + (error ? " · " + error : ""),
        opened.length + " abertos · " + resolved.length + " resolvidos · " + pendingOpened.length + " entradas ainda pendentes",
        "Comparação com " + compare + " · " + comparison.opened + " abertos e " + comparison.resolved + " resolvidos",
        "Backlog atual de " + backlog.length + " chamados, incluindo " + stopped.length + " parados",
        "SLA de primeira resposta " + pct(responseSla.percentage) + " (" + responseSla.measured + " medidos)",
        "SLA de solução " + pct(solutionSla.percentage) + " (" + solutionSla.measured + " medidos)",
        "CSAT " + pct(csat.percentage) + " (" + csat.measured + " respostas)",
      ].join("\n"));
      notify("Resumo copiado.");
    } catch {
      notify("Não foi possível copiar. Verifique a permissão da área de transferência.");
    }
  }
  const inspect = (title: string, rows: Ticket[]) => setDetail({ title, tickets: rows });
  const chartScope = JSON.stringify([portfolio, period, from, to, owner, client, range && interval(range.start, range.end)]);
  const content = results && range && [
    <Overview key={"overview" + chartScope} presenting={!!frozen} results={results} inspect={inspect} asOf={time} />,
    <Quality key={"quality" + chartScope} results={results} inspect={inspect} />,
    <TeamAnalysis key={"team" + chartScope} results={results} inspect={inspect} scope={scope} range={range} selected={pair} onSelect={compareOwners} />,
    <PortfolioAnalysis key={"portfolio" + chartScope} results={results} inspect={inspect} />,
    <Box key={"delivery" + chartScope} id="team-results-deliveries">
      <ClientDeliveryInsights tickets={scope} start={range.start} end={range.end}
        teamRange={{ startDate: localDateKey(range.start), endDate: localDateKey(range.end) }}
        compareWith={{ start: results.comparison.previousStart, end: results.comparison.previousEnd }}
        onShowTickets={(title, ids, _key, taskCount) => {
          const keys = new Set(ids);
          setDetail({ title, tickets: scope.filter(t => keys.has(t.id)), taskCount });
        }} />
    </Box>,
  ];
  const detailDrawer = detail && <Details detail={detail} context={context} portfolio={portfolio} close={() => setDetail(null)} />;
  const comparisonNote = <Typography variant="body2" color="text.secondary">
    Comparação com {compare}{partial && " · dia atual em andamento"}
  </Typography>;
  const warning = error && data && <Alert severity="warning">{error}</Alert>;
  if (frozen && content) return <>
    <Dialog className="team-show" fullScreen open sx={{ zIndex: theme => theme.zIndex.drawer - 1 }} aria-labelledby="team-slide"
      slotProps={{ paper: { sx: { bgcolor: "background.default", backgroundImage: "none", borderRadius: 0, border: 0, maxWidth: "100vw", maxHeight: "100dvh" } } }}
      onClose={() => freeze(null)}
      onKeyDown={e => {
        if (detail || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest("input,textarea,[role=combobox],[role=listbox],[role=menu]")) return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          step(i => Math.min(chapters.length - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1))));
        }
      }}>
      <Stack direction="row" sx={{ ...wrap, justifyContent: "space-between", px: 3, py: 1.5, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Box sx={{ flex: "1 1 300px", minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography id="team-slide" variant="h6" aria-live="polite" sx={{ fontWeight: 900 }}>Resultados da Equipe · {chapters[chapter]}</Typography>
          <Typography variant="body2" color="text.secondary">{context} · Consulta fixada em {readAt}</Typography>
        </Box>
        <Stack direction="row" sx={wrap}>
          <Button disabled={!chapter} startIcon={<ChevronLeftRounded />} onClick={() => step(chapter - 1)}>Anterior</Button>
          <strong>{chapter + 1} / {chapters.length}</strong>
          <Button disabled={chapter === chapters.length - 1} endIcon={<ChevronRightRounded />} onClick={() => step(chapter + 1)}>Próxima</Button>
          <Button variant="outlined" onClick={() => freeze(null)}>Sair · Esc</Button>
        </Stack>
      </Stack>
      <Box sx={{ bgcolor: "divider", height: 3, flexShrink: 0 }} aria-hidden>
        <Box sx={{ bgcolor: "primary.main", height: "100%", width: ((chapter + 1) / chapters.length * 100) + "%" }} />
      </Box>
      <Box key={chapter} sx={{ overflowY: "auto", flex: 1, p: { xs: 1.5, md: 3 } }}>
        <Stack spacing={2.5} sx={{
          mx: "auto", maxWidth: 1680, "& [data-kpi-grid] > .MuiCard-root": { height: "auto", minHeight: { md: 146 } },
          "& [data-kpi-grid] .MuiTypography-body2": { fontSize: { lg: "1rem" } },
          "& [data-kpi-grid] .MuiTypography-caption": { fontSize: { lg: ".9rem" } },
          "& .MuiTableCell-root": { py: 1 },
          "& .MuiTypography-body2, & .MuiButton-root": { fontSize: { lg: "1rem" } },
        }}>
          {warning}
          {chapter === 0 && comparisonNote}
          {content[chapter]}
        </Stack>
      </Box>
    </Dialog>
    {detailDrawer}
  </>;
  return <Stack className="team-results" spacing={2}>
    <PageHeader appearance="neutral" eyebrow="Gestão · Reunião semanal" title="Resultados da Equipe"
      description={context} meta={updatedAt && "Consulta em " + readAt + " · Brasília"}
      action={<Stack className="team-controls" direction="row" sx={wrap}>
        <Button disabled={loading} onClick={snapshot.refresh} startIcon={<RefreshRounded />}>{loading ? "Atualizando" : "Atualizar"}</Button>
        <Button disabled={!results} onClick={copy} startIcon={<ContentCopyOutlined />}>Copiar resumo</Button>
        <Button variant="outlined" disabled={!results} onClick={() => window.print()} startIcon={<FileDownloadOutlined />}>Exportar PDF</Button>
        <Button variant="contained" disabled={!results || loading} startIcon={<PresentToAllOutlined />}
          onClick={() => { step(0); freeze(snapshot); }}>Apresentar</Button>
      </Stack>} />
    <Box className="team-controls" sx={{ display: "grid", gap: 1.5, alignItems: "center", bgcolor: "background.paper",
      p: 1.5, border: 1, borderColor: "divider", borderRadius: "var(--hub-radius-lg)", "& > *": { minWidth: 0 },
      gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0,1fr))", lg: "1fr 1fr 1.25fr 1.3fr auto" } }}>
      <PortfolioFilter onChange={clearPeople} />
      <TextField id="team-period" select size="small" label="Período" value={period} onChange={e => {
        if (e.target.value === "custom" && range && !from && !to) {
          setFrom(localDateKey(range.start)); setTo(localDateKey(range.end));
        }
        compareOwners([]);
        setPeriod(e.target.value as TeamPeriod);
      }}>
        {Object.entries(periodLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>
      <Autocomplete size="small" options={owners} value={owner} onChange={(_, v) => { compareOwners([]); setOwner(v); }}
        renderInput={params => <TextField {...params} label="Responsável" placeholder="Toda a equipe" />} />
      <Autocomplete size="small" options={clients} value={client} onChange={(_, v) => { compareOwners([]); setClient(v); }}
        renderInput={params => <TextField {...params} label="Cliente" placeholder="Todos os clientes" />} />
      <Button onClick={reset}>Limpar filtros</Button>
      {period === "custom" && <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ gridColumn: "1/-1" }}>
        {[from, to].map((v, i) => <TextField key={i} label={i ? "Até" : "De"} type="date" size="small" value={v} error={!range}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: localDateKey(new Date(checkedAt)) } }}
          onChange={e => { compareOwners([]); (i ? setTo : setFrom)(e.target.value); }} />)}
      </Stack>}
    </Box>
    {warning}
    {!range ? <Alert severity="warning">Informe datas válidas até hoje, com a data inicial igual ou anterior à final.</Alert>
      : !data ? <ContentState kind={loading ? "loading" : "error"} description={error ?? undefined} onRetry={snapshot.refresh} />
      : !content ? <ContentState kind="empty" title="Nenhum atendimento público para estes filtros"
          description="Confira a carteira, o responsável e o cliente." onEmptyAction={reset} /> :
      content.map((node, i) => <Box component="section" key={chapters[i]} sx={{ minWidth: 0 }}>
        <Stack direction="row" sx={{ ...wrap, justifyContent: "space-between", mb: 1.25 }}>
          <Typography variant="h6" sx={{ fontWeight: 850 }}>{chapters[i]}</Typography>
          {i === 0 && comparisonNote}
        </Stack>
        {node}
      </Box>)}
    {detailDrawer}
    <HubToast message={notice} onClose={() => notify("")} />
  </Stack>;
}

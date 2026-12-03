import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Alert, Autocomplete, Box, Button, ButtonBase, Chip, Drawer, MenuItem, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow,
  TextField, Typography, useTheme,
} from "@mui/material";
import { ChevronRightRounded, DownloadOutlined, FactCheckOutlined, LaunchRounded, PictureAsPdfOutlined } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { api, getApiErrorMessage } from "../services/api";
import { downloadReport, reportErrorMessage } from "../utils/reportDownload";
import { detailDrawerPaperSx } from "../theme/layoutTokens";
import { ContentState } from "./ContentState";
import { DetailPanelHeader } from "./DetailPanel";
import { ExecutiveSection } from "./ExecutiveSection";
import { SelectableLines } from "./ExecutiveChartControls";
import { KpiCard } from "./KpiCard";
import { KpiGrid } from "./KpiGrid";

type Kind = "support" | "bug" | "improvement" | "adaptation" | "other";
const kindLabels: Record<Kind, string> = { support: "Suporte", bug: "Bug", improvement: "Melhoria", adaptation: "Adequação", other: "Outras categorias" };
const evidenceLabels = { reported: "Relato registrado", temporal: "Indício temporal" };
const taskScopeLabels = { ticket: "Atendimento do setor", module: "Cliente e módulo no Azure", process: "Cliente e rotina no Azure" };
type Sector = { key: string; label: string };
type SectorScope = { client: string; sector: string; from: string; to: string };
type Ticket = {
  id: number; subject: string; openedAt: string; month: string; status: string; open: boolean; kind: Kind;
  category: string | null; routine: string; service: string | null; owner: string | null; cause: string | null;
  priority: string | null; impact: string | null; declaredTaskId: number | null; taskIds: number[];
  routineSource: "service" | "subject" | "unknown"; classificationReview: { label: string; evidence: string } | null;
  movideskTaskType: string | null; movideskTaskStatus: string | null; movideskTaskVersions: string[];
};
type Task = {
  id: number; title: string; kind: "Correção" | "Evolução"; state: string; process: string | null;
  closedAt: string | null; versions: string[]; ticketIds: number[]; scopeEvidence: keyof typeof taskScopeLabels;
  conclusionSource: "closed" | "state" | null; versionSource: "azure" | "movidesk" | null; conflictingVersion: boolean;
};
type ReleaseCase = {
  ticketId: number; routine: string; openedAt: string; evidence: keyof typeof evidenceLabels;
  versions: string[]; taskIds: number[]; reason: string;
};
type Group = { ticketIds: number[]; open: number; routine: string };
type TaskClaim = { ticketId: number };
type Report = {
  scope: SectorScope; sectorLabel: string; generatedAt: string; observedThrough?: string; releaseReviewDays: number;
  summary: {
    opened: number; support: number; bug: number; improvement: number; adaptation: number; open: number; earlierOpen: number;
    criticalOpen: number; corrections: number; evolutions: number; evolutionsConcluded: number;
    recurrenceGroups: number; releaseCases: number; unclassifiedArea: number;
  };
  tickets: Ticket[]; pending: Ticket[]; critical: Ticket[]; tasks: Task[]; deliveries: Task[]; releaseCases: ReleaseCase[];
  concludedInPeriod: Task[]; taskClaims: TaskClaim[];
  monthly: Array<{ month: string; total: number; corrections: number; evolutions: number } & Record<Kind, number>>;
  gaps: Array<{ key: string; title: string; count: number; action: string; ticketIds: number[]; taskIds: number[] }>;
  themes: Array<Group & { inferred: number }>; recurrences: Array<Group & { title: string; critical: number }>;
  categories: Array<{ label: string; ticketIds: number[] }>;
  versions: Array<{ version: string; latest: string; taskIds: number[]; corrections: number; evolutions: number }>;
  coverage: {
    withoutVersion: number; withoutConclusionDate: number; unverifiedLinks: number; routineBySubject: number;
    unknownRoutine: number; movideskCompletedWithoutConfirmation: number;
  };
};
type Inspect = { title: string; ticketIds?: number[]; taskIds?: number[]; reviews?: ReleaseCase[] };
type Format = "xlsx" | "internal" | "client";

const reportEndpoint = "/reports/client-sector";
const brDateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const brMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
const number = new Intl.NumberFormat("pt-BR");
const textDate = (value: string) => value.split("-").reverse().join("/");
const formatDateTime = (value: string) => brDateTime.format(new Date(value));
const monthLabel = (month: string) => brMonth.format(new Date(`${month}-01T00:00:00Z`));
const groupHeadingSx = { fontWeight: 800, mb: .75 } as const;
const rowSx = {
  display: "flex", width: "100%", textAlign: "left", justifyContent: "space-between", alignItems: "center", gap: 1,
  py: .8, px: .7, borderRadius: 1, "&:hover": { bgcolor: "action.hover" },
  "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "info.main" },
} as const;

export function ClientSectorReportPanel({ from, to, clients }: { from: string; to: string; clients: string[] }) {
  const [client, setClient] = useState("");
  const [sector, setSector] = useState("");
  const [loaded, setLoaded] = useState<{ client: string; sectors: Sector[] } | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [result, setResult] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<Format | null>(null);
  const [error, setError] = useState("");
  const [inspect, setInspect] = useState<Inspect | null>(null);
  const theme = useTheme();
  const accent = theme.palette.mode === "dark" ? "#94baff" : "#385cae";
  const report = result?.scope.client === client && result.scope.sector === sector && result.scope.from === from && result.scope.to === to
    ? result : null;
  const choices = loaded?.client === client ? loaded.sectors : [];
  const optionsLoading = Boolean(client && loaded?.client !== client && !optionsError);

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    api.get<{ sectors: Sector[] }>(reportEndpoint + "/options", { signal: controller.signal, params: { client } })
      .then(response => { if (!controller.signal.aborted) setLoaded({ client, sectors: response.data.sectors }); })
      .catch(cause => {
        if (!controller.signal.aborted) setOptionsError(getApiErrorMessage(cause, "Não foi possível consultar os setores."));
      });
    return () => controller.abort();
  }, [client, optionsRetry]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !sector || !from || !to || from > to || busy) return;
    setBusy(true);
    setError("");
    setInspect(null);
    try {
      const response = await api.get<Report>(reportEndpoint, { params: { client, sector, from, to }, timeout: 60_000 });
      setResult(response.data);
    } catch (cause) {
      setError(await reportErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function exportFile(format: Format) {
    if (!report || file) return;
    const extension = format === "xlsx" ? "xlsx" : "pdf";
    setFile(format);
    setError("");
    try {
      await downloadReport(`${reportEndpoint}.${extension}`,
        { ...report.scope, audience: format === "xlsx" ? undefined : format }, `diagnostico-setorial.${extension}`);
    } catch (cause) {
      setError(await reportErrorMessage(cause));
    } finally {
      setFile(null);
    }
  }

  return <ExecutiveSection title="Diagnóstico executivo por setor"
    subtitle="Cruze os atendimentos do cliente com correções, evoluções e versões registradas no Azure."
    appearance="neutral" accent={accent} icon={<FactCheckOutlined />}>
    <Stack spacing={2.2}>
      <Box component="form" onSubmit={generate} sx={{
        display: "grid", alignItems: "start", gap: 1.25,
        gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.35fr) minmax(0, 1fr) auto" },
      }}>
        <Autocomplete options={clients} value={client || null} onChange={(_, value) => {
          setClient(value ?? "");
          setSector("");
          setOptionsError("");
          setError("");
        }} disabled={busy}
          renderInput={params => <TextField {...params} label="Cliente da carteira SIMER" placeholder="Selecionar cliente" />} />
        <TextField select fullWidth label="Setor" value={choices.some(item => item.key === sector) ? sector : ""}
          onChange={event => { setSector(event.target.value); setError(""); }} disabled={!choices.length || busy}
          helperText={optionsLoading ? "Consultando os setores do cliente…" : client && !optionsError && !choices.length ? "Nenhum setor identificado para este cliente." : undefined}
          slotProps={{ inputLabel: { shrink: true } }}>
          <MenuItem value="" disabled>Selecionar setor</MenuItem>
          {choices.map(item => <MenuItem key={item.key} value={item.key}>{item.label}</MenuItem>)}
        </TextField>
        <Button color="info" variant="contained" type="submit" disabled={!client || !sector || !from || !to || from > to || busy}
          sx={{ minHeight: 40 }}>{busy ? "Gerando…" : "Gerar relatório"}</Button>
      </Box>
      {optionsError && <Alert severity="error" action={<Button color="inherit" onClick={() => {
        setOptionsError("");
        setOptionsRetry(value => value + 1);
      }}>Tentar novamente</Button>}>{optionsError}</Alert>}
      {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
      {busy ? <ContentState kind="loading" title="Cruzando atendimentos e entregas" minHeight={170} />
        : report && <>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.1} sx={{ justifyContent: "space-between", alignItems: { md: "center" } }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 850 }}>{report.sectorLabel}</Typography>
              <Typography variant="body2" color="text.secondary">{report.scope.client} · {textDate(from)} a {textDate(to)}</Typography>
              {report.observedThrough && report.observedThrough < to && <Typography variant="caption" color="text.secondary">
                Registros observados até {textDate(report.observedThrough)}
              </Typography>}
            </Box>
            <Stack direction="row" spacing={.65} useFlexGap sx={{ flexWrap: "wrap" }}>
              <Button color="info" variant="outlined" startIcon={<DownloadOutlined />} disabled={Boolean(file)}
                onClick={() => void exportFile("xlsx")}>{file === "xlsx" ? "Preparando Excel…" : "Excel interno detalhado"}</Button>
              <Button color="info" variant="outlined" startIcon={<PictureAsPdfOutlined />} disabled={Boolean(file)}
                onClick={() => void exportFile("internal")}>{file === "internal" ? "Preparando PDF…" : "PDF Diretoria e Coordenação"}</Button>
              <Button color="info" variant="outlined" startIcon={<PictureAsPdfOutlined />} disabled={Boolean(file)}
                onClick={() => void exportFile("client")}>{file === "client" ? "Preparando PDF…" : "PDF para o cliente"}</Button>
            </Stack>
          </Stack>
          <SectorReportResults report={report} open={setInspect} />
        </>}
    </Stack>
    {report && inspect && <SectorRecordsDrawer report={report} inspect={inspect} onClose={() => setInspect(null)} />}
  </ExecutiveSection>;
}

const brasiliaMonth = new Intl.DateTimeFormat("en-CA", { month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
function brasiliaMonthKey(value: string) {
  const parts = Object.fromEntries(brasiliaMonth.formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}`;
}

function SectorReportResults({ report: r, open }: { report: Report; open: (value: Inspect) => void }) {
  const theme = useTheme();
  const dark = theme.palette.mode === "dark";
  const blue = dark ? "#94baff" : "#385cae";
  const violet = dark ? "#beb0fa" : "#6a4bb0";
  const rose = dark ? "#f0a4b1" : "#a93c55";
  const taskIds = (kind: Task["kind"]) => r.deliveries.filter(task => task.kind === kind).map(task => task.id);
  const ticketIds = (tickets: Ticket[]) => tickets.map(ticket => ticket.id);
  const evolutions = (r.concludedInPeriod ?? r.deliveries).filter(task => task.kind === "Evolução");
  const toReview = r.tickets.filter(ticket => ticket.classificationReview);
  const cards = [
    { title: "Atendimentos abertos", value: r.summary.opened, subtitle: "Aberturas no período", ticketIds: ticketIds(r.tickets), accent: blue },
    { title: "Pendências atuais", value: r.summary.open, subtitle: `${number.format(r.summary.earlierOpen)} do saldo anterior`, ticketIds: ticketIds(r.pending), accent: blue },
    { title: "Críticos em aberto", value: r.summary.criticalOpen, subtitle: "Prioridade P1 ou bloqueio registrado", ticketIds: ticketIds(r.critical.filter(row => row.open)), accent: rose },
    { title: "Correções entregues", value: r.summary.corrections, subtitle: "Conclusão oficial e versão registrada", taskIds: taskIds("Correção"), accent: violet },
    { title: "Evoluções entregues", value: r.summary.evolutions, subtitle: `${number.format(evolutions.length)} concluídas no Azure`, taskIds: taskIds("Evolução"), accent: violet },
    { title: "Assuntos recorrentes", value: r.summary.recurrenceGroups, subtitle: "Sintomas semelhantes na mesma rotina", ticketIds: r.recurrences.flatMap(group => group.ticketIds), accent: blue },
  ];
  const kinds: Kind[] = ["support", "bug", "improvement", "adaptation", "other"];
  return <>
    <KpiGrid sx={{ gap: 1.25, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" } }}>
      {cards.map(({ title, value, subtitle, accent, ...selection }) => <KpiCard
        key={title} appearance="neutral" density="compact" title={title} value={number.format(value)} subtitle={subtitle} accent={accent}
        onClick={() => open({ title, ...selection })}
      />)}
    </KpiGrid>

    <ReportSection title="Tratativas para a reunião">
      {r.gaps.length ? <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: .65 }}>
        {r.gaps.map(gap => <ReportRow key={gap.key} label={gap.title} detail={gap.action} value={number.format(gap.count)}
          onClick={gap.ticketIds.length || gap.taskIds.length ? () => open(gap) : undefined} />)}
      </Box> : <Typography variant="body2" color="text.secondary">Nenhum ponto de atenção identificado pelos critérios do relatório.</Typography>}
    </ReportSection>

    <ReportSection title="Evolução mensal do setor" subtitle="Aberturas pela data do Movidesk. Entregas pela conclusão oficial no Azure.">
      <SelectableLines embedded title="" description="" data={r.monthly.map(row => ({ ...row, label: monthLabel(row.month) }))}
        series={[{ key: "total", name: "Aberturas", color: blue }, { key: "corrections", name: "Correções entregues", color: violet },
          { key: "evolutions", name: "Evoluções entregues", color: dark ? "#efbb78" : "#aa631e" }]}
        onInspect={(month, series) => {
          const title = monthLabel(month);
          if (series === "total") open({ title: `Atendimentos de ${title}`, ticketIds: ticketIds(r.tickets.filter(ticket => ticket.month === month)) });
          else {
            const kind = series === "corrections" ? "Correção" : "Evolução";
            const monthTasks = r.deliveries.filter(task => task.kind === kind && task.closedAt &&
              brasiliaMonthKey(task.closedAt) === month);
            open({ title: `Entregas de ${title}`, taskIds: monthTasks.map(task => task.id) });
          }
        }} />
    </ReportSection>

    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" }, gap: 1.35 }}>
      <ReportSection title="Perfil dos atendimentos" subtitle="Categoria atual no Movidesk.">
        <Stack direction="row" spacing={.6} useFlexGap sx={{ flexWrap: "wrap", mb: .7 }}>
          {kinds.map(kind => {
            const rows = r.tickets.filter(ticket => ticket.kind === kind);
            return <Chip key={kind} size="small" variant="outlined" label={`${kindLabels[kind]} · ${number.format(rows.length)}`}
              onClick={() => open({ title: kindLabels[kind], ticketIds: ticketIds(rows) })} />;
          })}
        </Stack>
        <Box sx={{ maxHeight: 245, overflowY: "auto" }}>
          {r.categories.map(group => <ReportRow key={group.label} label={group.label} value={number.format(group.ticketIds.length)}
            onClick={() => open({ title: group.label, ticketIds: group.ticketIds })} />)}
        </Box>
        {toReview.length > 0 && <Button color="info" size="small" onClick={() => open({
          title: "Conferência de classificação", ticketIds: ticketIds(toReview),
        })}>Conferir classificações e vínculos</Button>}
      </ReportSection>
      <ReportSection title="Rotinas mais acionadas" subtitle="Volume de aberturas e pendências do período.">
        <BoundedList empty={!r.themes.length}>
          {r.themes.map(row => <ReportRow key={row.routine} label={row.routine}
            detail={[`${number.format(row.open)} em aberto`, row.inferred > 0 && `${number.format(row.inferred)} pelo assunto`].filter(Boolean).join(" · ")}
            value={number.format(row.ticketIds.length)} onClick={() => open({ title: row.routine, ticketIds: row.ticketIds })} />)}
        </BoundedList>
      </ReportSection>
      <ReportSection title="Assuntos recorrentes" subtitle="Sintomas semelhantes na mesma rotina.">
        <BoundedList empty={!r.recurrences.length}>
          {r.recurrences.map(row => <ReportRow key={row.ticketIds[0]} label={row.title} detail={`${row.routine} · ${row.open} em aberto · ${row.critical} críticos`}
            value={number.format(row.ticketIds.length)} onClick={() => open({ title: row.title, ticketIds: row.ticketIds })} />)}
        </BoundedList>
      </ReportSection>
      <ReportSection title="Casos críticos" subtitle="P1 ou bloqueio registrado, com o status atual do atendimento.">
        <BoundedList empty={!r.critical.length}>
          {r.critical.map(row => <ReportRow key={row.id} label={`#${row.id} · ${row.subject}`}
            detail={[row.impact, row.priority, row.status].filter(Boolean).join(" · ")}
            onClick={() => open({ title: "Caso crítico", ticketIds: [row.id] })} />)}
        </BoundedList>
      </ReportSection>
      <ReportSection title="Versões com entregas" subtitle="Tarefas com conclusão oficial e versão de entrega registrada.">
        <BoundedList empty={!r.versions.length}>
          {r.versions.map(row => <ReportRow key={row.version} label={row.version}
            detail={`${row.corrections} correções · ${row.evolutions} evoluções · ${formatDateTime(row.latest)}`}
            onClick={() => open({ title: `Entregas da versão ${row.version}`, taskIds: row.taskIds })} />)}
        </BoundedList>
        {evolutions.length > 0 && <Button color="info" size="small"
          onClick={() => open({ title: "Evoluções concluídas", taskIds: evolutions.map(task => task.id) })}>Ver evoluções concluídas</Button>}
      </ReportSection>
      <ReportSection title="Casos após atualização ou melhoria" subtitle={`Relatos no Movidesk e indícios de até ${r.releaseReviewDays} dias na mesma rotina.`}>
        <BoundedList empty={!r.releaseCases.length}>
          {r.releaseCases.map(row => <ReportRow key={row.ticketId} label={`#${row.ticketId} · ${row.routine}`}
            detail={[evidenceLabels[row.evidence], ...row.versions].join(" · ")}
            onClick={() => open({ title: "Evidências após entrega", ticketIds: [row.ticketId], taskIds: row.taskIds, reviews: [row] })} />)}
        </BoundedList>
      </ReportSection>
    </Box>
    <ReportSection title="Cobertura dos dados">
      <Typography variant="body2" color="text.secondary">
        {number.format(r.coverage.withoutVersion)} conclusões no período sem versão de entrega · {number.format(r.coverage.withoutConclusionDate)} tarefas vinculadas sem data oficial de conclusão · {number.format(r.coverage.unverifiedLinks)} vínculos a validar
      </Typography>
      <Stack direction="row" useFlexGap spacing={.65} sx={{ flexWrap: "wrap", mt: .8 }}>
        {r.coverage.routineBySubject > 0 && <Chip size="small" variant="outlined" color="info"
          label={`${number.format(r.coverage.routineBySubject)} rotinas pelo assunto`} onClick={() => open({
            title: "Rotinas identificadas pelo assunto", ticketIds: ticketIds(r.tickets.filter(ticket => ticket.routineSource === "subject")),
          })} />}
        {r.coverage.unknownRoutine > 0 && <Chip size="small" variant="outlined"
          label={`${number.format(r.coverage.unknownRoutine)} chamados com rotina a identificar`} onClick={() => open({
            title: "Rotinas a identificar", ticketIds: ticketIds(r.tickets.filter(ticket => ticket.routineSource === "unknown")),
          })} />}
        {r.taskClaims?.length > 0 && <Chip size="small" variant="outlined" color="warning" label="Consultar vínculos a validar"
          onClick={() => open({ title: "Vínculos de desenvolvimento a validar", ticketIds: r.taskClaims.map(row => row.ticketId) })} />}
      </Stack>
      {r.coverage.movideskCompletedWithoutConfirmation > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .6 }}>
        {number.format(r.coverage.movideskCompletedWithoutConfirmation)} tarefas constam como concluídas com versão no Movidesk e aguardam confirmação do vínculo e da data no Azure.
      </Typography>}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .65 }}>
        O relatório usa o status atual dos atendimentos. A confirmação da versão instalada e do impacto no processo é feita com o cliente.
      </Typography>
    </ReportSection>
  </>;
}

function ReportSection({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <Box component="section" sx={{ minWidth: 0, p: { xs: 1.1, md: 1.45 }, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
    <Typography component="h3" variant="subtitle2" sx={groupHeadingSx}>{title}</Typography>
    {subtitle && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>{subtitle}</Typography>}
    {children}
  </Box>;
}

function BoundedList({ empty, children }: { empty: boolean; children: ReactNode }) {
  return empty ? <Typography variant="body2" color="text.secondary">Sem registros neste recorte.</Typography>
    : <Stack spacing={.2} sx={{ overflowY: "auto", maxHeight: 235, p: .2 }}>{children}</Stack>;
}

function ReportRow({ label, detail, value, onClick }: { label: string; detail?: string; value?: string; onClick?: () => void }) {
  const content = <>
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: 750, overflowWrap: "anywhere" }}>{label}</Typography>
      {detail && <Typography color="text.secondary" variant="caption" sx={{ display: "block", mt: .15 }}>{detail}</Typography>}
    </Box>
    {value && <Typography variant="body2" sx={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{value}</Typography>}
    {onClick && <ChevronRightRounded fontSize="small" sx={{ flexShrink: 0, color: "text.secondary" }} />}
  </>;
  return onClick ? <ButtonBase onClick={onClick} sx={rowSx}>{content}</ButtonBase> : <Box sx={rowSx}>{content}</Box>;
}

function SectorRecordsDrawer({ report, inspect, onClose }: { report: Report; inspect: Inspect; onClose: () => void }) {
  const [ticketPage, setTicketPage] = useState(0);
  const [taskPage, setTaskPage] = useState(0);
  const perPage = 10;
  const allTickets = new Map([...report.tickets, ...report.pending, ...report.critical].map(ticket => [ticket.id, ticket]));
  const tickets = [...new Set(inspect.ticketIds ?? [])].flatMap(id => allTickets.get(id) ?? []);
  const tasks = report.tasks.filter(task => inspect.taskIds?.includes(task.id));
  return <Drawer anchor="right" open onClose={onClose} slotProps={{ paper: { sx: { ...detailDrawerPaperSx, backgroundImage: "none" } } }}>
    <Box sx={{ p: { xs: 1.35, md: 2 } }}>
      <DetailPanelHeader appearance="neutral" eyebrow={report.sectorLabel} title={inspect.title} identifier={report.scope.client} onClose={onClose} />
      <Stack spacing={1.5}>
        {inspect.reviews?.map(review => <Alert severity={review.evidence === "reported" ? "info" : "warning"} key={review.ticketId}>
          <strong>{evidenceLabels[review.evidence]}</strong> · {review.reason}
          {review.versions.length > 0 && <Typography variant="caption" sx={{ display: "block" }}>Versões: {review.versions.join(", ")}</Typography>}
        </Alert>)}
        {tickets.length > 0 && <ReportSection title="Atendimentos Movidesk">
          <TableContainer><Table size="small" aria-label="Atendimentos do relatório" sx={{ minWidth: 350 }}>
            <TableHead><TableRow><TableCell>Atendimento</TableCell><TableCell>Classificação e status</TableCell></TableRow></TableHead>
            <TableBody>{tickets.slice(ticketPage * perPage, (ticketPage + 1) * perPage).map(ticket => <TableRow key={ticket.id}>
              <TableCell sx={{ verticalAlign: "top" }}>
                <Typography variant="body2" sx={{ fontWeight: 750 }}>{ticket.subject}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatDateTime(ticket.openedAt)} · {ticket.routine}{ticket.routineSource === "subject" && " (pelo assunto)"}
                </Typography>
                <Box><Button color="info" component={Link} to={`/tickets?movidesk=${ticket.id}`} endIcon={<LaunchRounded />}>Atendimento #{ticket.id}</Button></Box>
              </TableCell>
              <TableCell sx={{ verticalAlign: "top" }}>
                <Typography variant="body2">{ticket.category ?? "Sem categoria"} · {ticket.status}</Typography>
                <Typography color="text.secondary" variant="caption">{[ticket.priority, ticket.impact, ticket.cause].filter(Boolean).join(" · ")}</Typography>
                {ticket.classificationReview && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .45 }}>
                  <strong>{ticket.classificationReview.label}</strong> · {ticket.classificationReview.evidence}
                </Typography>}
                {ticket.declaredTaskId && !ticket.taskIds.includes(ticket.declaredTaskId) && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .45 }}>
                  {[`Task #${ticket.declaredTaskId} informada no Movidesk`, ticket.movideskTaskType, ticket.movideskTaskStatus,
                    ...(ticket.movideskTaskVersions ?? [])].filter(Boolean).join(" · ")}
                </Typography>}
                {ticket.taskIds.map(id => {
                  const task = report.tasks.find(row => row.id === id);
                  return task && <Box key={id}><Button component={Link} color="info" to={taskRoute(task)}>Tarefa #{id}</Button></Box>;
                })}
              </TableCell>
            </TableRow>)}</TableBody>
          </Table></TableContainer>
          {tickets.length > perPage && <TablePagination component="div" count={tickets.length} page={ticketPage}
            rowsPerPage={perPage} rowsPerPageOptions={[perPage]} onPageChange={(_, value) => setTicketPage(value)} />}
        </ReportSection>}
        {tasks.length > 0 && <ReportSection title="Tarefas no Azure">
          {tasks.slice(taskPage * perPage, (taskPage + 1) * perPage).map(task => <Box key={task.id}
            sx={{ borderBottom: "1px solid", borderColor: "divider", py: .8 }}>
            <Typography variant="body2" sx={{ fontWeight: 750 }}>{task.title}</Typography>
            <Typography color="text.secondary" variant="caption">
              {[task.kind, task.state, task.closedAt && formatDateTime(task.closedAt),
                task.versions.length ? task.versions.join(", ") : task.closedAt && "Versão a confirmar", taskScopeLabels[task.scopeEvidence]].filter(Boolean).join(" · ")}
            </Typography>
            {(task.conclusionSource === "state" || task.versionSource === "movidesk") && <Typography color="text.secondary" variant="caption" sx={{ display: "block" }}>
              {[task.conclusionSource === "state" && "Conclusão pela mudança de estado no Azure",
                task.versionSource === "movidesk" && "Versão Entregue Task do Movidesk"].filter(Boolean).join(" · ")}
            </Typography>}
            {task.conflictingVersion && <Typography color="text.secondary" variant="caption" sx={{ display: "block" }}>
              Conferir divergência entre as versões registradas.
            </Typography>}
            <Box><Button component={Link} color="info" to={taskRoute(task)} endIcon={<LaunchRounded />}>Abrir Tarefa #{task.id}</Button></Box>
          </Box>)}
          {tasks.length > perPage && <TablePagination component="div" count={tasks.length} page={taskPage}
            rowsPerPage={perPage} rowsPerPageOptions={[perPage]} onPageChange={(_, value) => setTaskPage(value)} />}
        </ReportSection>}
        {!tickets.length && !tasks.length && <ContentState kind="empty" title="Nenhum registro nesta seleção" description="A verificação está sem ocorrências no recorte." />}
      </Stack>
    </Box>
  </Drawer>;
}

function taskRoute(task: Task) {
  return `/${task.kind === "Evolução" ? "evolucoes" : "correcoes"}?task=${task.id}`;
}

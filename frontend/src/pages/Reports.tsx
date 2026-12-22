import { useAnalysisPortfolio } from "../components/AnalysisPortfolio";
import {
  Alert, Box, Button, Card, CardContent, Chip, IconButton, MenuItem, Stack, TextField, Typography, useTheme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import {
  AssessmentOutlined, BugReportOutlined, BusinessOutlined, CloseRounded, DownloadOutlined, FactCheckOutlined,
  GroupsOutlined, InsertChartOutlined, PictureAsPdfOutlined, QueryStatsOutlined, SellOutlined,
} from "@mui/icons-material";
import { Fragment, useEffect, useRef, useState } from "react";
import { ClientSectorFilters, ClientSectorReportPreview, type ClientSectorReport } from "../components/ClientSectorReportPanel";
import { ContentState } from "../components/ContentState";
import { ExecutiveSection } from "../components/ExecutiveSection";
import { ManagementReportPreview, type ManagementReportPreviewData } from "../components/ManagementReportPreview";
import { PageHeader } from "../components/PageHeader";
import { api } from "../services/api";
import { aliareColors } from "../theme/theme";
import { coordinationPresetRange, coordinationRangeDays, formatCoordinationRange, type CoordinationRange } from "../utils/coordinationPeriod";
import { downloadReport, reportErrorMessage } from "../utils/reportDownload";

type ReportScope = "client-sector" | "executive" | "analysts" | "sla" | "clients" | "development" | "versions" | "operational-causes" | "operational-errors";
type ReportFormat = "xlsx" | "pdf";
type FilterKey = "client" | "analyst" | "category" | "ticketStatus" | "workItemType" | "azureState" | "version";
type Filters = Partial<Record<FilterKey | "sector", string>>;
type Params = Filters & { from: string; to: string };
type FilterOptions = Record<"clients" | "analysts" | "categories" | "problemCategories" | "ticketStatuses" | "workItemTypes" | "azureStates" | "versions", string[]>;
type ReportDefinition = {
  scope: ReportScope;
  title: string;
  description: string;
  topics: string[];
  icon: typeof AssessmentOutlined;
  accent: string;
  fields?: FilterKey[];
};
type PreviewData =
  | { kind: "sector"; report: ClientSectorReport }
  | { kind: "management"; report: ManagementReportPreviewData };
type Preview = {
  definition: ReportDefinition;
  params: Params;
} & ({ state: "loading" } | { state: "error"; error: string } | { state: "ready"; data: PreviewData });

const OPERATIONAL_START = "2026-01-01";
const dateLabel = (value: string) => value.split("-").reverse().join("/");
const REPORT_PERIODS = [
  ["month", "Este mês"],
  ["lastMonth", "Mês passado"],
  ["90d", "Últimos 90 dias"],
  ["365d", "Últimos 365 dias"],
  ["history", "Desde " + dateLabel(OPERATIONAL_START)],
  ["custom", "Personalizado"],
] as const;
type ReportPreset = typeof REPORT_PERIODS[number][0];
type ReportPeriod = CoordinationRange & { preset: ReportPreset };

function reportPeriod(preset: Exclude<ReportPreset, "custom">, reference: Date): ReportPeriod {
  const range = coordinationPresetRange(preset === "history" ? "month" : preset, reference);
  return {
    preset,
    startDate: preset === "history" || range.startDate < OPERATIONAL_START ? OPERATIONAL_START : range.startDate,
    endDate: range.endDate,
  };
}

const EMPTY_OPTIONS: FilterOptions = { clients: [], analysts: [], categories: [], problemCategories: [], ticketStatuses: [], workItemTypes: [], azureStates: [], versions: [] };
const filterDefinitions: Record<FilterKey, [string, keyof FilterOptions]> = {
  client: ["Cliente", "clients"], analyst: ["Analista", "analysts"], category: ["Categoria", "categories"],
  ticketStatus: ["Status do atendimento", "ticketStatuses"], workItemType: ["Tipo de tarefa", "workItemTypes"],
  azureState: ["Estado da tarefa", "azureStates"], version: ["Versão", "versions"],
};

const REPORTS: ReportDefinition[] = [
  { scope: "client-sector", title: "Diagnóstico executivo por setor", description: "Cruze os atendimentos do setor com correções, ajustes e versões do Azure.",
    topics: ["Recorrências e criticidade", "Entregas", "Prioridades"], icon: FactCheckOutlined, accent: aliareColors.info },
  { scope: "executive", title: "Histórico e Saúde do Cliente", description: "Indicadores da carteira para visitas, reuniões e acompanhamento da operação.",
    topics: ["Atendimentos", "SLA", "Correções"], icon: AssessmentOutlined, accent: aliareColors.green, fields: ["client", "analyst", "category"] },
  { scope: "analysts", title: "Analistas e Produtividade", description: "Compare o volume e a situação dos atendimentos atribuídos a cada responsável.",
    topics: ["Ranking", "Participação", "Situação dos chamados"], icon: GroupsOutlined, accent: aliareColors.info, fields: ["analyst", "client", "ticketStatus"] },
  { scope: "sla", title: "SLA e Atendimento", description: "Acompanhe o cumprimento dos prazos e a cobertura da medição.",
    topics: ["Dentro e fora do prazo", "Sem medição", "Tendência mensal"], icon: QueryStatsOutlined, accent: aliareColors.purple, fields: ["client", "analyst", "category", "ticketStatus"] },
  { scope: "clients", title: "Clientes", description: "Identifique a concentração dos chamados e a composição de cada carteira.",
    topics: ["Ranking de clientes", "Categorias", "Situação"], icon: BusinessOutlined, accent: aliareColors.cyan, fields: ["client", "category", "ticketStatus"] },
  { scope: "development", title: "Correções de Suporte", description: "Acompanhe as correções de suporte e sustentação registradas no Azure.",
    topics: ["Priorização", "Bloqueios", "Estados Azure"], icon: BugReportOutlined, accent: aliareColors.warning, fields: ["client", "analyst", "azureState"] },
  { scope: "versions", title: "Versões", description: "Consulte correções, ajustes e apoios com versão registrada.",
    topics: ["Versões individuais", "Tipos de tarefa", "Estados Azure"], icon: SellOutlined, accent: "#cf4a65", fields: ["version", "client", "workItemType", "azureState"] },
  { scope: "operational-causes", title: "Causas e Soluções de Contorno", description: "Acompanhe causas registradas e a concentração de problemas por área.",
    topics: ["Causas", "Áreas", "Prevenção"], icon: QueryStatsOutlined, accent: "#ba7609", fields: ["client", "analyst", "category", "ticketStatus"] },
  { scope: "operational-errors", title: "Erro Operacional por Área", description: "Identifique onde os erros operacionais se concentram para orientar treinamentos.",
    topics: ["Incidência por área", "Evolução mensal", "Chamados"], icon: AssessmentOutlined, accent: "#d24b55", fields: ["client", "analyst", "ticketStatus"] },
];
const REPORT_ROWS = REPORTS.filter((_, index) => index % 2 === 0).map((_, index) => REPORTS.slice(index * 2, index * 2 + 2));
const EXPORTS: Array<{ format: ReportFormat; label: string }> = [
  { format: "xlsx", label: "Excel interno detalhado" },
  { format: "pdf", label: "PDF Diretoria e Coordenação" },
];

const generateId = (scope: ReportScope) => "generate-report-" + scope;
const resultId = "report-preview";
const appliedFilterSx = {
  maxWidth: "100%",
  height: "auto",
  minHeight: 25,
  "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", py: .35, lineHeight: 1.35 },
} as const;

export function Reports() {
  const source=useAnalysisPortfolio();
  return <PortfolioReports key={source.key} source={source}/>;
}

function PortfolioReports({source}:{source:ReturnType<typeof useAnalysisPortfolio>}) {
  const endpointBase = source.endpoint+"/reports";
  const [calendar] = useState(() => {
    const reference = new Date();
    const recent = reportPeriod("365d", reference);
    const initial = recent.startDate === OPERATIONAL_START ? reportPeriod("history", reference) : recent;
    return { reference, initial, hasLastMonth: reportPeriod("lastMonth", reference).endDate >= OPERATIONAL_START };
  });
  const [options, setOptions] = useState<FilterOptions>(EMPTY_OPTIONS);
  const [optionsError, setOptionsError] = useState("");
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [exporting, setExporting] = useState<ReportFormat | null>(null);
  const [exportError, setExportError] = useState("");
  const request = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<ReportScope | null>(null);
  const previewParams = preview?.params;

  useEffect(() => {
    const controller = new AbortController();
    void api.get<FilterOptions>(endpointBase+"/filters", { signal: controller.signal })
      .then(response => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(response.data?.clients)) throw new Error("Resposta de filtros inválida.");
        setOptions({ ...EMPTY_OPTIONS, ...response.data });
        setOptionsError("");
      })
      .catch(async cause => {
        const message = await reportErrorMessage(cause, "Não foi possível carregar os filtros dos relatórios.");
        if (!controller.signal.aborted) setOptionsError(message);
      });
    return () => controller.abort();
  }, [optionsRetry,endpointBase]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!previewParams) {
      const scope = returnFocus.current;
      returnFocus.current = null;
      if (scope) document.getElementById(generateId(scope))?.focus();
      return;
    }
    const element = resultRef.current;
    element?.focus({ preventScroll: true });
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element?.scrollIntoView({ behavior: instant ? "auto" : "smooth", block: "start" });
  }, [previewParams]);

  async function generate(definition: ReportDefinition, params: Params) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPreview({ definition, params, state: "loading" });
    setExportError("");
    try {
      const endpoint = endpointBase + "/" + definition.scope;
      const config = { params, signal: controller.signal, timeout: 120_000 };
      let data: PreviewData;
      if (definition.scope === "client-sector") {
        const { data: report } = await api.get<ClientSectorReport>(endpoint, config);
        if (!report?.summary || !Array.isArray(report.monthly) || !Array.isArray(report.adjustments)) {
          throw new Error("A resposta do diagnóstico está incompleta. Atualize o backend e gere o relatório novamente.");
        }
        data = { kind: "sector", report };
      } else {
        const { data: report } = await api.get<ManagementReportPreviewData>(endpoint, config);
        if (!Array.isArray(report?.metrics) || !Array.isArray(report.timeline?.months)) throw new Error("A API retornou uma resposta inválida para a prévia.");
        data = { kind: "management", report };
      }
      if (!controller.signal.aborted) setPreview({ definition, params, state: "ready", data });
    } catch (cause) {
      const error = await reportErrorMessage(cause);
      if (!controller.signal.aborted) setPreview({ definition, params, state: "error", error });
    }
  }

  async function exportFile(format: ReportFormat) {
    if (preview?.state !== "ready" || exporting) return;
    const { definition, params } = preview;
    const generation = request.current;
    setExporting(format);
    setExportError("");
    try {
      await downloadReport(endpointBase + "/" + definition.scope + "." + format, params,
        "techlead-hub-" + (source.scoped?source.phase+"-":"") + definition.scope + "-" + params.from + "-" + params.to + "." + format);
    } catch (cause) {
      const error = await reportErrorMessage(cause);
      if (request.current === generation && !generation?.signal.aborted) setExportError(error);
    } finally {
      setExporting(null);
    }
  }

  function closePreview() {
    returnFocus.current = preview?.definition.scope ?? null;
    request.current?.abort();
    setPreview(null);
  }

  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <PageHeader eyebrow={"Gestão · "+source.label} action={source.picker} title="Relatórios Gerenciais" description="Escolha o período e os filtros no card do relatório. Gere a análise na tela e exporte em Excel ou PDF." />

    {optionsError && <Alert severity="warning" action={<Button size="small" color="inherit" onClick={() => {
      setOptionsError("");
      setOptionsRetry(value => value + 1);
    }}>Recarregar filtros</Button>}>{optionsError}</Alert>}

    {REPORT_ROWS.map(row => <Fragment key={row[0].scope}>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
        {row.map(definition => {
          const expanded = preview?.definition.scope === definition.scope;
          return <ReportCard key={definition.scope} endpointBase={endpointBase} portfolioLabel={source.label} definition={definition} options={options} calendar={calendar}
            loading={expanded && preview.state === "loading"} expanded={expanded}
            onGenerate={params => void generate(definition, params)} />;
        })}
      </Box>
      {preview && row.some(definition => definition.scope === preview.definition.scope) &&
        <Box ref={resultRef} id={resultId} role="region" aria-label={"Prévia de " + preview.definition.title}
          tabIndex={-1} sx={{ minWidth: 0, scrollMarginTop: 85, outline: "none" }}>
          <ExecutiveSection appearance="neutral" title={preview.definition.title}
            subtitle={source.label+" · "+dateLabel(preview.params.from) + " a " + dateLabel(preview.params.to)}
            accent={preview.definition.accent} icon={<preview.definition.icon />}
            action={<IconButton aria-label="Fechar prévia" onClick={closePreview}><CloseRounded /></IconButton>}>
            {preview.state === "loading" && <ContentState kind="loading" title="Consolidando o relatório" />}
            {preview.state === "error" && <ContentState kind="error" title="Não foi possível gerar a análise" description={preview.error}
              onRetry={() => void generate(preview.definition, preview.params)} />}
            {preview.state === "ready" && <Stack spacing={2}>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) auto" },
                gap: 1.25, alignItems: "start" }}>
                <Stack direction="row" spacing={.6} useFlexGap sx={{ flexWrap: "wrap", minWidth: 0 }}>
                  {Object.entries(filterDefinitions).flatMap(([key, [label]]) => {
                    const value = preview.params[key as FilterKey];
                    return value ? [<Chip key={key} label={label + " · " + value} size="small" variant="outlined" sx={appliedFilterSx} />] : [];
                  })}
                  {preview.data.kind === "sector" && <Chip label={"Setor ou serviço · " + preview.data.report.sectorLabel} size="small" variant="outlined" sx={appliedFilterSx} />}
                  {preview.data.kind === "management" && !Object.keys(preview.params).some(key =>
                    key in filterDefinitions && Boolean(preview.params[key as FilterKey])) &&
                    <Typography variant="body2" color="text.secondary">Carteira SIMER · {source.label}</Typography>}
                </Stack>
                <Box sx={{ display: { xs: "grid", sm: "flex" }, gridTemplateColumns: "minmax(0, 1fr)",
                  flexWrap: "wrap", gap: .75, "& > .MuiButton-root": { whiteSpace: "normal", textAlign: "center" } }}>
                  {EXPORTS.map(({ format, label }) => <Button key={format} variant={format === "xlsx" ? "contained" : "outlined"}
                    size="small" startIcon={format === "xlsx" ? <DownloadOutlined /> : <PictureAsPdfOutlined />}
                    loading={exporting === format} disabled={exporting !== null} onClick={() => void exportFile(format)}>
                    {label}
                  </Button>)}
                </Box>
              </Box>
              {exportError && <Alert severity="error" onClose={() => setExportError("")}>{exportError}</Alert>}
              {preview.data.kind === "sector" ? <ClientSectorReportPreview projectPhase={source.scoped?source.phase:undefined} report={preview.data.report} />
                : <ManagementReportPreview report={preview.data.report} accent={preview.definition.accent} />}
            </Stack>}
          </ExecutiveSection>
        </Box>}
    </Fragment>)}
  </Stack>;
}

function ReportCard({ endpointBase, portfolioLabel, definition, options, calendar, expanded, loading, onGenerate }: {
  endpointBase:string; portfolioLabel:string;
  definition: ReportDefinition; options: FilterOptions; expanded: boolean; loading: boolean;
  calendar: { reference: Date; initial: ReportPeriod; hasLastMonth: boolean };
  onGenerate: (params: Params) => void;
}) {
  const [filters, setFilters] = useState<Filters>({});
  const [period, setPeriod] = useState(calendar.initial);
  const Icon = definition.icon;
  const dark = useTheme().palette.mode === "dark";
  const accent = definition.accent;
  const sector = definition.scope === "client-sector";
  const today = calendar.initial.endDate;
  const { startDate, endDate, preset } = period;
  const custom = preset === "custom";
  const days = coordinationRangeDays(period);
  const periodError = !startDate || !endDate ? "Informe as datas inicial e final."
    : startDate > endDate ? "A data inicial deve ser anterior ou igual à data final."
    : !days || startDate < OPERATIONAL_START || endDate > today ? "Selecione datas entre " + dateLabel(OPERATIONAL_START) + " e " + dateLabel(today) + "."
    : days > 3660 ? "Selecione um período de até 10 anos."
    : "";
  const disabled = Boolean(periodError) || loading || (sector && (!filters.client || !filters.sector));
  const hasChanges = preset !== calendar.initial.preset || Object.values(filters).some(Boolean);
  const titleId = "report-title-" + definition.scope;
  const periodErrorId = periodError ? "report-period-error-" + definition.scope : undefined;

  function changeFilters(values: Filters) {
    setFilters(current => ({ ...current, ...values }));
  }

  return <Card component="form" aria-labelledby={titleId} onSubmit={event => {
    event.preventDefault();
    if (!disabled) onGenerate({ ...filters, from: startDate, to: endDate });
  }} elevation={0} sx={{
    minWidth: 0, height: "100%", position: "relative", border: "1px solid",
    borderColor: expanded ? alpha(accent, .65) : "divider", borderRadius: 2.5, overflow: "hidden",
    background: dark ? "linear-gradient(145deg, " + alpha(accent, .09) + ", #111b2b 52%)"
      : "linear-gradient(145deg, " + alpha(accent, .065) + ", #fff 52%)",
    "&::before": { content: '""', position: "absolute", inset: "0 0 auto", height: 4, bgcolor: accent },
  }}>
    <CardContent sx={{ height: "100%", p: { xs: 1.75, md: 2.4 }, display: "flex", flexDirection: "column", gap: 1.7 }}>
      <Stack direction="row" spacing={1.4} sx={{ alignItems: "flex-start", minWidth: 0 }}>
        <Box sx={{ width: 43, height: 43, flexShrink: 0, borderRadius: 2, bgcolor: alpha(accent, dark ? .22 : .12),
          color: dark ? "text.primary" : accent, display: "grid", placeItems: "center" }}><Icon /></Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography id={titleId} component="h2" variant="h6" sx={{ fontWeight: 800, lineHeight: 1.25 }}>{definition.title}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .45 }}>{definition.description}</Typography>
        </Box>
      </Stack>
      <Stack direction="row" useFlexGap spacing={.65} sx={{ flexWrap: "wrap" }}>
        {definition.topics.map(topic => <Chip key={topic} size="small" label={topic}
          sx={{ bgcolor: alpha(accent, dark ? .18 : .085), color: "text.primary", fontWeight: 650 }} />)}
      </Stack>
      <Box sx={{ pt: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
        <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: .9, minHeight: 25 }}>
          <Typography variant="body2" sx={{ fontWeight: 800 }}>Filtros deste relatório</Typography>
          {hasChanges && <Button type="button" size="small" onClick={() => {
            setFilters({});
            setPeriod(calendar.initial);
          }}>Limpar filtros</Button>}
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.3 }}>
          <TextField select fullWidth size="small" label="Período" value={preset} sx={{ gridColumn: "1 / -1" }}
            helperText={custom ? undefined : periodError || formatCoordinationRange(period)}
            error={!custom && Boolean(periodError)}
            onChange={event => {
              const value = event.target.value as ReportPreset;
              setPeriod(current => value === "custom" ? { ...current, preset: value } : reportPeriod(value, calendar.reference));
            }}>
            {REPORT_PERIODS.filter(([value]) => value !== "365d" || calendar.initial.preset === "365d")
              .map(([value, label]) => <MenuItem key={value} value={value}
                disabled={value === "lastMonth" && !calendar.hasLastMonth}>{label}</MenuItem>)}
          </TextField>
          {custom && <>
            <TextField fullWidth size="small" label="Data inicial" type="date" value={startDate} error={Boolean(periodError)}
              onChange={({ target: { value } }) => setPeriod(current => ({ ...current, startDate: value }))}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: OPERATIONAL_START, max: today, "aria-describedby": periodErrorId } }} />
            <TextField fullWidth size="small" label="Data final" type="date" value={endDate} error={Boolean(periodError)}
              onChange={({ target: { value } }) => setPeriod(current => ({ ...current, endDate: value }))}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: OPERATIONAL_START, max: today, "aria-describedby": periodErrorId } }} />
            {periodError && <Typography id={periodErrorId} role="alert" variant="caption" color="error.main" sx={{ gridColumn: "1 / -1" }}>
              {periodError}
            </Typography>}
          </>}
          {sector ? <ClientSectorFilters portfolioLabel={portfolioLabel} reportEndpoint={endpointBase+"/client-sector"} clients={options.clients} client={filters.client ?? ""} sector={filters.sector ?? ""}
            onClient={client => changeFilters({ client, sector: undefined })} onSector={value => changeFilters({ sector: value })} />
            : definition.fields?.map(field => {
              const [label, list] = filterDefinitions[field];
              const values = definition.scope === "operational-causes" && field === "category"
                ? options.problemCategories : options[list];
              return <TextField key={field} select fullWidth size="small" label={label} value={filters[field] ?? ""}
                onChange={event => changeFilters({ [field]: event.target.value })}
                slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, renderValue: value => value ? String(value) : "Todos" } }}
                sx={{ minWidth: 0, "& .MuiSelect-select": { textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" } }}>
                <MenuItem value="">Todos</MenuItem>
                {values.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </TextField>;
            })}
        </Box>
      </Box>
      <Button id={generateId(definition.scope)} type="submit" variant="contained" color="info" startIcon={<InsertChartOutlined />}
        loading={loading} disabled={disabled} aria-expanded={expanded} aria-controls={expanded ? resultId : undefined}
        sx={{ alignSelf: "flex-start", mt: "auto" }}>Gerar relatório</Button>
    </CardContent>
  </Card>;
}

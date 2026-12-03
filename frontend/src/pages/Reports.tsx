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
import { downloadReport, reportErrorMessage } from "../utils/reportDownload";

type ReportScope = "client-sector" | "executive" | "analysts" | "sla" | "clients" | "development" | "versions" | "operational-causes" | "operational-errors";
type ReportFormat = "xlsx" | "internal" | "client";
type FilterKey = "client" | "analyst" | "category" | "ticketStatus" | "workItemType" | "azureState" | "version";
type Filters = Partial<Record<FilterKey | "sector", string>>;
type Params = Filters & { from: string; to: string };
type FilterOptions = Record<"clients" | "analysts" | "categories" | "ticketStatuses" | "workItemTypes" | "azureStates" | "versions", string[]>;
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
const EMPTY_OPTIONS: FilterOptions = { clients: [], analysts: [], categories: [], ticketStatuses: [], workItemTypes: [], azureStates: [], versions: [] };
const filterDefinitions: Record<FilterKey, [string, keyof FilterOptions]> = {
  client: ["Cliente", "clients"], analyst: ["Analista", "analysts"], category: ["Categoria", "categories"],
  ticketStatus: ["Status do atendimento", "ticketStatuses"], workItemType: ["Tipo de tarefa", "workItemTypes"],
  azureState: ["Estado da tarefa", "azureStates"], version: ["Versão", "versions"],
};

const REPORTS: ReportDefinition[] = [
  { scope: "client-sector", title: "Diagnóstico executivo por setor", description: "Cruze os atendimentos do setor com correções, evoluções e versões do Azure.",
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
  { scope: "versions", title: "Versões", description: "Consulte correções, evoluções e apoios com versão registrada.",
    topics: ["Versões individuais", "Tipos de tarefa", "Estados Azure"], icon: SellOutlined, accent: "#cf4a65", fields: ["version", "client", "workItemType", "azureState"] },
  { scope: "operational-causes", title: "Causas e Soluções de Contorno", description: "Acompanhe causas registradas e a concentração de problemas por área.",
    topics: ["Causas", "Áreas", "Prevenção"], icon: QueryStatsOutlined, accent: "#ba7609", fields: ["client", "analyst", "category", "ticketStatus"] },
  { scope: "operational-errors", title: "Erro Operacional por Área", description: "Identifique onde os erros operacionais se concentram para orientar treinamentos.",
    topics: ["Incidência por área", "Evolução mensal", "Chamados"], icon: AssessmentOutlined, accent: "#d24b55", fields: ["client", "analyst", "ticketStatus"] },
];
const REPORT_ROWS = REPORTS.filter((_, index) => index % 2 === 0).map((_, index) => REPORTS.slice(index * 2, index * 2 + 2));
const EXPORTS: Array<{ format: ReportFormat; label: string }> = [
  { format: "xlsx", label: "Excel interno detalhado" },
  { format: "internal", label: "PDF Diretoria e Coordenação" },
  { format: "client", label: "PDF para o cliente" },
];

function formatInputDate(date: Date) {
  return [
    date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
const dateLabel = (value: string) => value.split("-").reverse().join("/");
const generateId = (scope: ReportScope) => "generate-report-" + scope;
const resultId = "report-preview";

export function Reports() {
  const [today] = useState(() => formatInputDate(new Date()));
  const [from, setFrom] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 364);
    return formatInputDate(date) < OPERATIONAL_START ? OPERATIONAL_START : formatInputDate(date);
  });
  const [to, setTo] = useState(today);
  const [filters, setFilters] = useState<Partial<Record<ReportScope, Filters>>>({});
  const [options, setOptions] = useState<FilterOptions>(EMPTY_OPTIONS);
  const [optionsError, setOptionsError] = useState("");
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [exporting, setExporting] = useState<ReportFormat | null>(null);
  const [exportError, setExportError] = useState("");
  const request = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const previewParams = preview?.params;
  const validPeriod = Boolean(from && to && from >= OPERATIONAL_START && from <= to && to <= today);

  useEffect(() => {
    const controller = new AbortController();
    void api.get<FilterOptions>("/reports/filters", { signal: controller.signal })
      .then(response => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(response.data?.clients)) throw new Error("Resposta de filtros inválida.");
        setOptions(response.data);
        setOptionsError("");
      })
      .catch(async cause => {
        const message = await reportErrorMessage(cause, "Não foi possível carregar os filtros dos relatórios.");
        if (!controller.signal.aborted) setOptionsError(message);
      });
    return () => controller.abort();
  }, [optionsRetry]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!previewParams) return;
    const element = resultRef.current;
    element?.focus({ preventScroll: true });
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element?.scrollIntoView({ behavior: instant ? "auto" : "smooth", block: "start" });
  }, [previewParams]);

  function changeFilters(scope: ReportScope, values: Filters) {
    setFilters(current => ({ ...current, [scope]: { ...current[scope], ...values } }));
  }

  function setPreset(preset: "month" | "previous" | "recent" | "all") {
    const date = new Date();
    const start = new Date(date);
    if (preset === "month") start.setDate(1);
    if (preset === "previous") start.setFullYear(date.getFullYear(), date.getMonth() - 1, 1);
    if (preset === "recent") start.setDate(start.getDate() - 89);
    const startValue = preset === "all" ? OPERATIONAL_START : formatInputDate(start);
    const endValue = preset === "previous" ? formatInputDate(new Date(date.getFullYear(), date.getMonth(), 0)) : today;
    setFrom(startValue < OPERATIONAL_START ? OPERATIONAL_START : startValue);
    setTo(endValue < OPERATIONAL_START ? OPERATIONAL_START : endValue);
  }

  async function generate(definition: ReportDefinition, params: Params) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPreview({ definition, params, state: "loading" });
    setExportError("");
    try {
      const endpoint = "/reports/" + definition.scope;
      const config = { params, signal: controller.signal, timeout: 120_000 };
      let data: PreviewData;
      if (definition.scope === "client-sector") {
        const { data: report } = await api.get<ClientSectorReport>(endpoint, config);
        if (!report?.summary || !Array.isArray(report.monthly)) throw new Error("A API retornou uma resposta inválida para a prévia.");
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
    const extension = format === "xlsx" ? "xlsx" : "pdf";
    setExporting(format);
    setExportError("");
    try {
      await downloadReport("/reports/" + definition.scope + "." + extension,
        { ...params, audience: format === "xlsx" ? undefined : format },
        "techlead-hub-" + definition.scope + "-" + params.from + "-" + params.to + "." + extension);
    } catch (cause) {
      const error = await reportErrorMessage(cause);
      if (request.current === generation && !generation?.signal.aborted) setExportError(error);
    } finally {
      setExporting(null);
    }
  }

  function closePreview() {
    const scope = preview?.definition.scope;
    request.current?.abort();
    setPreview(null);
    if (scope) document.getElementById(generateId(scope))?.focus({ preventScroll: true });
  }

  const errorPeriod = Boolean(from && to && !validPeriod);
  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <PageHeader eyebrow="Gestão" title="Relatórios Gerenciais" description="Escolha um relatório, gere a análise na tela e exporte o recorte em Excel ou PDF." />

    <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2.5 }}>
      <CardContent>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 800, mb: 1.1 }}>Período dos relatórios</Typography>
        <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} sx={{ alignItems: { lg: "center" }, justifyContent: "space-between" }}>
          <Stack direction="row" spacing={.8} useFlexGap sx={{ flexWrap: "wrap" }} aria-label="Períodos rápidos">
            <Button size="small" variant="outlined" onClick={() => setPreset("month")}>Este mês</Button>
            <Button size="small" variant="outlined" onClick={() => setPreset("previous")}>Mês passado</Button>
            <Button size="small" variant="outlined" onClick={() => setPreset("recent")}>90 dias</Button>
            <Button size="small" variant="outlined" onClick={() => setPreset("all")}>Desde {dateLabel(OPERATIONAL_START)}</Button>
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2}>
            <TextField size="small" label="Data inicial" type="date" value={from} onChange={event => setFrom(event.target.value)} error={errorPeriod}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: OPERATIONAL_START, max: to || today } }} />
            <TextField size="small" label="Data final" type="date" value={to} onChange={event => setTo(event.target.value)} error={errorPeriod}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: from || OPERATIONAL_START, max: today } }} />
          </Stack>
        </Stack>
        {errorPeriod && <Typography variant="caption" color="error.main" sx={{ display: "block", mt: .8 }}>
          Selecione um período válido entre {dateLabel(OPERATIONAL_START)} e {dateLabel(today)}.
        </Typography>}
      </CardContent>
    </Card>

    {optionsError && <Alert severity="warning" action={<Button size="small" color="inherit" onClick={() => {
      setOptionsError("");
      setOptionsRetry(value => value + 1);
    }}>Recarregar filtros</Button>}>{optionsError}</Alert>}

    {REPORT_ROWS.map(row => <Fragment key={row[0].scope}>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, gap: 2 }}>
        {row.map(definition => {
          const selectedFilters = filters[definition.scope] ?? {};
          const expanded = preview?.definition.scope === definition.scope;
          return <ReportCard key={definition.scope} definition={definition} filters={selectedFilters} options={options}
            validPeriod={validPeriod} loading={expanded && preview.state === "loading"} expanded={expanded}
            onChange={values => changeFilters(definition.scope, values)}
            onClear={() => setFilters(current => ({ ...current, [definition.scope]: {} }))}
            onGenerate={() => void generate(definition, { ...selectedFilters, from, to })} />;
        })}
      </Box>
      {preview && row.some(definition => definition.scope === preview.definition.scope) &&
        <Box ref={resultRef} id={resultId} tabIndex={-1} sx={{ minWidth: 0, scrollMarginTop: 85, outline: "none" }}>
          <ExecutiveSection appearance="neutral" title={preview.definition.title}
            subtitle={dateLabel(preview.params.from) + " a " + dateLabel(preview.params.to)}
            accent={preview.definition.accent} icon={<preview.definition.icon />}
            action={<IconButton aria-label="Fechar prévia" onClick={closePreview}><CloseRounded /></IconButton>}>
            {preview.state === "loading" && <ContentState kind="loading" title="Consolidando o relatório" />}
            {preview.state === "error" && <ContentState kind="error" title="Não foi possível gerar a análise" errorDetail={preview.error}
              onRetry={() => void generate(preview.definition, preview.params)} />}
            {preview.state === "ready" && <Stack spacing={2}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ justifyContent: "space-between", alignItems: { md: "center" } }}>
                <Stack direction="row" spacing={.6} useFlexGap sx={{ flexWrap: "wrap", minWidth: 0 }}>
                  {Object.entries(filterDefinitions).flatMap(([key, [label]]) => {
                    const value = preview.params[key as FilterKey];
                    return value ? [<Chip key={key} label={label + " · " + value} size="small" variant="outlined" sx={{ maxWidth: "100%" }} />] : [];
                  })}
                  {preview.data.kind === "sector" && <Chip label={"Setor · " + preview.data.report.sectorLabel} size="small" variant="outlined" />}
                  {preview.data.kind === "management" && !Object.keys(preview.params).some(key =>
                    key in filterDefinitions && Boolean(preview.params[key as FilterKey])) &&
                    <Typography variant="body2" color="text.secondary">Carteira operacional SIMER</Typography>}
                </Stack>
                <Stack direction="row" spacing={.75} useFlexGap sx={{ flexWrap: "wrap", flexShrink: 0 }}>
                  {EXPORTS.map(({ format, label }) => <Button key={format} variant={format === "xlsx" ? "contained" : "outlined"}
                    size="small" startIcon={format === "xlsx" ? <DownloadOutlined /> : <PictureAsPdfOutlined />}
                    loading={exporting === format} disabled={exporting !== null} onClick={() => void exportFile(format)}>
                    {label}
                  </Button>)}
                </Stack>
              </Stack>
              {exportError && <Alert severity="error" onClose={() => setExportError("")}>{exportError}</Alert>}
              {preview.data.kind === "sector" ? <ClientSectorReportPreview report={preview.data.report} />
                : <ManagementReportPreview report={preview.data.report} accent={preview.definition.accent} />}
            </Stack>}
          </ExecutiveSection>
        </Box>}
    </Fragment>)}
  </Stack>;
}

function ReportCard({ definition, filters, options, validPeriod, expanded, loading, onChange, onClear, onGenerate }: {
  definition: ReportDefinition; filters: Filters; options: FilterOptions; validPeriod: boolean; expanded: boolean; loading: boolean;
  onChange: (values: Filters) => void; onClear: () => void; onGenerate: () => void;
}) {
  const Icon = definition.icon;
  const dark = useTheme().palette.mode === "dark";
  const accent = definition.accent;
  const sector = definition.scope === "client-sector";
  const disabled = !validPeriod || loading || (sector && (!filters.client || !filters.sector));
  return <Card component="form" onSubmit={event => { event.preventDefault(); if (!disabled) onGenerate(); }} elevation={0} sx={{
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
          <Typography component="h2" variant="h6" sx={{ fontWeight: 800, lineHeight: 1.25 }}>{definition.title}</Typography>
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
          {Object.values(filters).some(Boolean) && <Button size="small" onClick={onClear}>Limpar</Button>}
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.3 }}>
          {sector ? <ClientSectorFilters clients={options.clients} client={filters.client ?? ""} sector={filters.sector ?? ""}
            onClient={client => onChange({ client, sector: undefined })} onSector={value => onChange({ sector: value })} />
            : definition.fields?.map(field => {
              const [label, list] = filterDefinitions[field];
              return <TextField key={field} select fullWidth size="small" label={label} value={filters[field] ?? ""}
                onChange={event => onChange({ [field]: event.target.value })}
                slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true, renderValue: value => value ? String(value) : "Todos" } }}
                sx={{ minWidth: 0, "& .MuiSelect-select": { textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" } }}>
                <MenuItem value="">Todos</MenuItem>
                {options[list].map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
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

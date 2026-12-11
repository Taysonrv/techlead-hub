import { useEffect, useMemo, useState } from "react";
import {
  Autocomplete, Box, Button, InputAdornment, Stack, TextField, Typography,
} from "@mui/material";
import { ChevronRightRounded, SearchOutlined } from "@mui/icons-material";
import { useSearchParams } from "react-router-dom";
import { ContentState } from "../components/ContentState";
import { PageHeader } from "../components/PageHeader";
import { WeeklyQualityReviewPanel } from "../components/WeeklyQualityReviewPanel";
import { useFilters } from "../context/FiltersContext";
import { api, getApiErrorMessage } from "../services/api";
import { QualityOverview, QualityPanel, QualityTrend } from "../features/operational-quality/QualityOverview";
import { QualityRecordsDrawer, qualityEndpoint } from "../features/operational-quality/QualityRecordsDrawer";
import {
  historicalQualityMetric, qualityGroups, qualityIssueLabels, qualityMetrics, qualityNumber, qualityWorkItemRoute,
} from "../features/operational-quality/qualityMetrics";
import type { QualityData, QualityScope } from "../features/operational-quality/qualityTypes";

const analystDisplayNames: Record<string, string> = {
  "ALAN KARDEK DA SILVA BARROS NETO": "Alan Kardek da Silva Barros Neto",
  "DÉBORA DAL CORREIA": "Débora Dal Correia",
  "DIEGO OLIVEIRA ARANTES": "Diego Oliveira Arantes",
  "LUIZ ANTÔNIO COSTA CUNHA": "Luiz Antônio Costa Cunha",
  "RENAN BRENO CARVALHO": "Renan Breno Carvalho",
  "TAYSON ALVES DE ARAUJO": "Tayson Alves de Araujo",
  "THIAGO DE LIMA MACHADO": "Thiago de Lima Machado",
};

function drawerTitle(selection: string) {
  if (selection === "all") return "Pendências encontradas";
  if (qualityIssueLabels[selection]) return qualityIssueLabels[selection];
  const keys = selection.split("|||");
  const groupKey = qualityMetrics.find(metric => metric.key === keys[0])?.group;
  return groupKey && keys.length > 1 ? qualityGroups[groupKey].label : "Registros da pendência";
}

export function DataQuality() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selection = searchParams.get("issue") ?? "";
  const [data, setData] = useState<QualityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [type, setType] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const { clients, setClients, analysts, setAnalysts } = useFilters();

  const scope = useMemo<QualityScope>(() => ({
    type: type.length ? type.join("|||") : undefined,
    client: clients.length ? clients.join("|||") : undefined,
    user: analysts.length ? analysts.join("|||") : undefined,
    search: search || undefined,
  }), [type, clients, analysts, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(input.trim()), input.trim() ? 360 : 0);
    return () => window.clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get<QualityData>(qualityEndpoint, { params: { ...scope, summaryOnly: true }, signal: controller.signal, timeout: 45_000 })
      .then(result => { if (!controller.signal.aborted) setData(result.data); })
      .catch(requestError => {
        if (!controller.signal.aborted) setError(getApiErrorMessage(requestError, "Não foi possível carregar a qualidade dos dados."));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [scope, retry]);

  function openIssues(keys: string[]) {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (keys.length) {
        next.delete("review");
        next.set("issue", keys.join("|||"));
      } else {
        next.delete("issue");
      }
      return next;
    }, { replace: true });
  }

  const total = data?.samplesTotal ?? 0;
  const hasFilters = Boolean(type.length || clients.length || analysts.length || input);
  const historical = data?.summary[historicalQualityMetric.key] ?? 0;

  return <Stack spacing={{ xs: 1.5, md: 2 }} sx={{ pb: 4, minWidth: 0 }}>
    <PageHeader appearance="neutral" title="Qualidade operacional"
      description="Revise as inconsistências nos atendimentos e nas tarefas da carteira SIMER."
      meta={data && !loading && !error ? `${qualityNumber.format(total)} ${total === 1 ? "registro com pendência" : "registros com pendências"}` : undefined} />

    <WeeklyQualityReviewPanel issueLabels={qualityIssueLabels} workItemRoute={qualityWorkItemRoute} />

    <QualityPanel title="Filtros da análise"
      action={hasFilters && <Button color="info" onClick={() => { setType([]); setClients([]); setAnalysts([]); setInput(""); }}>
        Limpar filtros
      </Button>}>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", xl: "repeat(4, minmax(0, 1fr))" }, gap: 1.2 }}>
        <TextField fullWidth label="Pesquisar registros" placeholder="ID, assunto ou título" value={input}
          onChange={event => setInput(event.target.value)} slotProps={{
            input: { startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment> },
          }} />
        <QualityFilter label="Tipo de Tarefa" placeholder="Todos os tipos" choices={data?.filters.types} value={type} onChange={setType} />
        <QualityFilter label="Cliente" placeholder="Todos os clientes" choices={data?.filters.clients} value={clients} onChange={setClients} />
        <QualityFilter label="Analista" placeholder="Todos os analistas" choices={data?.filters.users} value={analysts} onChange={setAnalysts}
          labelFor={name => analystDisplayNames[name] ?? name} />
      </Box>
    </QualityPanel>

    {loading ? <ContentState kind="loading" title="Carregando a qualidade operacional" minHeight={220} />
      : error ? <ContentState kind="error" title={error} onRetry={() => setRetry(value => value + 1)} />
        : data && <>
          <QualityOverview summary={data.summary} criticalIssues={data.criticalIssues ?? []} openIssues={openIssues} />
          <QualityTrend points={data.trend ?? []} searching={Boolean(search)} />
          <QualityPanel title="Pendências encontradas" subtitle="Atendimentos e tarefas com pelo menos uma ocorrência no recorte."
            action={<Button variant="outlined" color="info" onClick={() => openIssues(["all"])} endIcon={<ChevronRightRounded />}>
              Ver registros ({qualityNumber.format(total)})
            </Button>}>
            <Stack direction="row" useFlexGap spacing={1} sx={{
              borderTop: "1px solid", borderColor: "divider", pt: 1, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center",
            }}>
              <Typography variant="body2" color="text.secondary">Revisão de registros concluídos</Typography>
              <Button color="info" endIcon={<ChevronRightRounded />} onClick={() => openIssues([historicalQualityMetric.key])}>
                {historicalQualityMetric.label} ({qualityNumber.format(historical)})
              </Button>
            </Stack>
          </QualityPanel>
        </>}
    {selection && <QualityRecordsDrawer key={`${selection}:${JSON.stringify(scope)}`} selection={selection} title={drawerTitle(selection)} scope={scope}
      onClose={() => openIssues([])} />}
  </Stack>;
}

function QualityFilter({ label, placeholder, choices, value, onChange, labelFor }: {
  label: string; placeholder: string; choices?: string[]; value: string[];
  onChange: (value: string[]) => void; labelFor?: (value: string) => string;
}) {
  return <Autocomplete multiple fullWidth size="small" disableCloseOnSelect
    options={[...new Set([...(choices ?? []), ...value])]} value={value}
    onChange={(_, next) => onChange(next)} getOptionLabel={labelFor} limitTags={1}
    sx={{ "& .MuiAutocomplete-tag": { maxWidth: "min(175px, 65%)" } }}
    renderInput={params => <TextField {...params} label={label} placeholder={value.length ? undefined : placeholder} />}
    slotProps={{ paper: { sx: { backgroundImage: "none" } } }}
  />;
}

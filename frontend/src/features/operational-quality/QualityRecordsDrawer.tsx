import { useEffect, useState } from "react";
import { Alert, Box, Button, Card, Chip, Drawer, Pagination, Stack, Typography } from "@mui/material";
import { ArrowBackRounded, DownloadOutlined, LaunchRounded } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { ContentState } from "../../components/ContentState";
import { DetailFieldGrid, DetailPanelHeader } from "../../components/DetailPanel";
import { api, getApiErrorMessage } from "../../services/api";
import {
  qualityDateTime, qualityDrawerPaper, qualityIssueDefinitions, qualityIssueLabels, qualityNumber, qualityWorkItemRoute,
} from "./qualityMetrics";
import type { QualityData, QualityRecord, QualityScope } from "./qualityTypes";

export const qualityEndpoint = "/workspace/data-quality";

export function QualityRecordsDrawer({ title, selection, scope, onClose }: {
  title: string; selection: string; scope: QualityScope; onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [details, setDetails] = useState<QualityRecord | null>(null);
  const [data, setData] = useState<QualityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const issue = selection === "all" ? undefined : selection;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get<QualityData>(qualityEndpoint, { params: { ...scope, issue, page }, signal: controller.signal, timeout: 45_000 })
      .then(result => { if (!controller.signal.aborted) setData(result.data); })
      .catch(requestError => {
        if (!controller.signal.aborted) setError(getApiErrorMessage(requestError, "Não foi possível carregar os registros."));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [issue, page, retry, scope]);

  async function exportRecords() {
    setExportError("");
    setExporting(true);
    try {
      const { data } = await api.get<QualityData>(qualityEndpoint, {
        params: { ...scope, issue, exportAll: true }, timeout: 60_000,
      });
      downloadQualityCsv(data.samples, selection);
    } catch (requestError) {
      setExportError(getApiErrorMessage(requestError, "Não foi possível exportar o recorte."));
    } finally {
      setExporting(false);
    }
  }

  const rule = qualityIssueDefinitions.find(metric => metric.key === selection)?.rule;
  const recordTotal = data?.samplesTotal ?? 0;
  return <Drawer anchor="right" open onClose={onClose} slotProps={{ paper: { sx: qualityDrawerPaper } }}>
    <Box sx={{ p: { xs: 1.4, sm: 2.25 } }}>
      <DetailPanelHeader appearance="neutral" eyebrow={details ? (details.source === "AZURE" ? "Tarefa Azure" : "Atendimento Movidesk") : "Qualidade operacional"}
        title={details?.title ?? title} onClose={onClose}
        identifier={details ? recordReference(details) : data && !loading ? `${qualityNumber.format(recordTotal)} ${recordTotal === 1 ? "registro" : "registros"}` : undefined} />
      {details ? <>
        <Button color="info" startIcon={<ArrowBackRounded />} onClick={() => setDetails(null)} sx={{ mb: 1.25 }}>Voltar à lista</Button>
        <RecordDetails record={details} />
      </> : <Stack spacing={1.2}>
        {rule && <Typography variant="body2" color="text.secondary">{rule}</Typography>}
        <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
          <Button variant="outlined" color="info" disabled={!recordTotal || loading || Boolean(error) || exporting}
            onClick={() => void exportRecords()} startIcon={<DownloadOutlined />}>
            {exporting ? "Preparando CSV…" : "Exportar CSV do recorte"}
          </Button>
        </Box>
        {exportError && <Alert severity="error">{exportError}</Alert>}
        {loading ? <ContentState kind="loading" title="Carregando registros" minHeight={170} />
          : error ? <ContentState kind="error" title={error} onRetry={() => setRetry(value => value + 1)} />
            : data?.samples.length ? <>
              {data.samples.map(record => <Card key={`${record.source}:${record.id}`} variant="outlined"
                sx={{ background: "transparent", boxShadow: "none", borderRadius: 1.5, p: 1.35 }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 750 }}>
                  {recordReference(record)} · {record.state}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 800, mt: .25 }}>{record.title}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {[record.client, record.assignedToName ?? record.createdByName].filter(Boolean).join(" · ")}
                </Typography>
                {record.issues?.length > 1 && <Stack direction="row" useFlexGap spacing={.5} sx={{ mt: .75, flexWrap: "wrap" }}>
                  {record.issues.map(key => <Chip key={key} size="small" label={qualityIssueLabels[key] ?? key} variant="outlined" />)}
                </Stack>}
                <Stack direction="row" spacing={.5} useFlexGap sx={{ mt: .7, flexWrap: "wrap", alignItems: "center" }}>
                  <Button size="small" color="info" onClick={() => setDetails(record)}>Ver evidências</Button>
                  <RecordLinks record={record} />
                </Stack>
              </Card>)}
              {data.totalPages > 1 && <Pagination size="small" aria-label="Páginas de registros"
                page={data.page} count={data.totalPages} onChange={(_, value) => setPage(value)} />}
            </> : <ContentState kind="empty" title="Nenhum registro encontrado" description="Este recorte não tem registros para a seleção." minHeight={140} />}
      </Stack>}
    </Box>
  </Drawer>;
}

function recordReference(record: QualityRecord) {
  return record.source === "AZURE" ? `Tarefa #${record.id}` : `Atendimento #${record.movideskTicket ?? record.id}`;
}

function RecordLinks({ record }: { record: QualityRecord }) {
  return <>
    {record.movideskTicket && <Button size="small" color="info" component={Link}
      to={`/tickets?movidesk=${record.movideskTicket}`} endIcon={<LaunchRounded fontSize="small" />}>
      Abrir atendimento
    </Button>}
    {record.taskNumber && (record.source === "AZURE" || record.taskState) && <Button size="small" color="info" component={Link}
      to={`${qualityWorkItemRoute(record.workItemType)}?task=${record.taskNumber}`} endIcon={<LaunchRounded fontSize="small" />}>
      Abrir Tarefa
    </Button>}
  </>;
}

function displayDate(value?: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? qualityDateTime.format(date) : undefined;
}

function formatList(value?: string | null) {
  return value?.split(/[;,\r\n]+/).map(item => item.trim()).filter(Boolean).join(", ");
}

function RecordDetails({ record }: { record: QualityRecord }) {
  const fields = Object.entries({
    Estado: record.state,
    Cliente: record.client,
    Responsável: record.assignedToName,
    "Criador da Tarefa": record.createdByName,
    "Responsável pela Tarefa": record.taskAssignedToName,
    Categoria: record.category,
    Causa: record.cause,
    Motivo: record.reason,
    Serviço: record.servicePath,
    Módulo: record.module,
    "Última movimentação": displayDate(record.lastMovement),
    "Prazo de primeira resposta": displayDate(record.firstResponseDueAt),
    Reaberturas: record.reopenCount,
    "Trocas de responsável": record.ownerHandoffs,
    "Avaliação mais recente": record.satisfactionScore,
    "Comentário da avaliação": record.satisfactionComment,
    "ID da Tarefa": record.taskNumber,
    "Estado da Tarefa": record.taskState,
    "Título da Tarefa": record.taskTitle,
    "Cliente da Tarefa": record.taskClient,
    "Clientes participantes": formatList(record.participantClients),
    "Atendimentos participantes": formatList(record.participantMovideskTickets),
    "Versão de cadastro": record.registeredVersion,
    "Versão de entrega": record.deliveredVersion,
    "Categoria sugerida": record.classificationReview?.suggestedCategory,
    "Indícios para revisão da categoria": record.classificationReview?.evidence.join(" · "),
    "Serviço sugerido": record.serviceSuggestion?.path,
    "Indícios para revisão do serviço": record.serviceSuggestion?.reasons.join(" "),
  }).filter(([, value]) => value !== null && value !== undefined && value !== "");
  return <Stack spacing={1.65}>
    <Stack spacing={.75}>
      {(record.issues ?? []).map(key => <Box key={key} sx={{ p: 1.2, border: "1px solid", borderColor: "divider", borderRadius: 1.5, bgcolor: "action.hover" }}>
        <Typography variant="body2" sx={{ fontWeight: 800 }}>{qualityIssueLabels[key] ?? key}</Typography>
        <Typography variant="body2" color="text.secondary">{record.evidence?.[key] ?? qualityIssueDefinitions.find(metric => metric.key === key)?.rule}</Typography>
      </Box>)}
    </Stack>
    <DetailFieldGrid fields={fields} />
    <Stack direction="row" spacing={.75} useFlexGap sx={{ flexWrap: "wrap" }}><RecordLinks record={record} /></Stack>
  </Stack>;
}

function downloadQualityCsv(records: QualityRecord[], selection: string) {
  const headings = ["Origem", "Atendimento", "Tarefa", "Assunto", "Tipo", "Estado", "Cliente", "Responsável",
    "Categoria", "Causa", "Motivo", "Serviço", "Versão de cadastro", "Versão entregue", "Prazo de primeira resposta", "Ocorrências", "Evidências"];
  const rows = records.map(record => [
    record.source, record.movideskTicket, record.taskNumber, record.title, record.workItemType, record.state,
    record.client, record.assignedToName ?? record.createdByName, record.category, record.cause, record.reason,
    record.servicePath, record.registeredVersion, record.deliveredVersion, displayDate(record.firstResponseDueAt),
    (record.issues ?? []).map(issue => qualityIssueLabels[issue] ?? issue).join(" · "),
    Object.values(record.evidence ?? {}).join(" · "),
  ]);
  const escaped = (value: unknown) => {
    const text = String(value ?? "");
    const spreadsheetSafe = /^\s*[=+\-@]/.test(text) ? "'" + text : text;
    return `"${spreadsheetSafe.replace(/"/g, '""')}"`;
  };
  const csv = [headings, ...rows].map(row => row.map(escaped).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `qualidade-${selection === "all" ? "todas-pendencias" : selection.split("|||")[0]}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

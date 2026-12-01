import { useEffect, useState, type FormEvent } from "react";
import { Alert, Box, Button, Chip, Drawer, LinearProgress, MenuItem, Pagination, Stack, Switch, TextField, Typography, FormControlLabel } from "@mui/material";
import { EventRepeatOutlined, RefreshOutlined } from "@mui/icons-material";
import { isAxiosError } from "axios";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { detailDrawerPaperSx } from "../theme/layoutTokens";
import { aliareColors } from "../theme/theme";
import { DetailPanelHeader } from "./DetailPanel";
import { ExecutiveSection } from "./ExecutiveSection";
import { KpiCard } from "./KpiCard";
import { KpiGrid } from "./KpiGrid";

type Run = { scheduledDate: string; publishedAt: string; pendingItems: number; issues: number; undeliverable: number; notifiedUsers: number };
type Schedule = { enabled: boolean; time: string; timeZone: string; nextDate: string | null; lastRun?: Run | null };
type ReviewItem = { id: number; title: string; client: string | null; source: "MOVIDESK" | "AZURE"; workItemType: string; issues: string[] };
type Review = {
  pendingItems: number; issues: number; issueCounts: Record<string, number>; filteredTotal: number;
  page: number; totalPages: number; items: ReviewItem[];
};

const reviewRoute = "/workspace/data-quality/weekly-review";
const scheduleRoute = reviewRoute + "/schedule";
const dateLabel = (value: string) => value.slice(0, 10).split("-").reverse().join("/");

function reviewErrorMessage(error: unknown, fallback: string) {
  if (isAxiosError(error) && error.response?.status === 404) {
    return "A revisão semanal está indisponível no backend conectado. Inicie o backend da versão atual do Hub e tente novamente.";
  }
  return getApiErrorMessage(error, fallback);
}

export function WeeklyQualityReviewPanel({ issueLabels, workItemRoute }: {
  issueLabels: Record<string, string>; workItemRoute: (type: string) => string;
}) {
  const { user } = useAuth();
  const userId = user?.id;
  const canManage = user?.role === "ADMIN" || user?.role === "COORDENADOR";
  const [params, setParams] = useSearchParams();
  const open = params.get("review") === "mine";
  const [loadedReview, setLoadedReview] = useState<{ userId: number; review: Review } | null>(null);
  const review = loadedReview?.userId === userId ? loadedReview?.review : undefined;
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewError, setReviewError] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [issue, setIssue] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState<Pick<Schedule, "enabled" | "time"> | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setScheduleError("");
    api.get<Schedule>(scheduleRoute, { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setSchedule(response.data); })
      .catch(error => {
        if (!controller.signal.aborted) setScheduleError(reviewErrorMessage(error, "Não foi possível consultar a programação da revisão."));
      });
    return () => controller.abort();
  }, [userId, refresh]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setLoading(true);
    setReviewError("");
    api.get<Review>(reviewRoute, { signal: controller.signal, params: { page, issue: issue || undefined }, timeout: 45_000 })
      .then(response => { if (!controller.signal.aborted) setLoadedReview({ userId, review: response.data }); })
      .catch(error => {
        if (!controller.signal.aborted) setReviewError(reviewErrorMessage(error, "Não foi possível consultar suas pendências."));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [open, userId, page, issue, refresh]);

  function showReview(value: boolean) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set("review", "mine");
      else next.delete("review");
      return next;
    }, { replace: true });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const response = await api.put<Schedule>(scheduleRoute, draft);
      setSchedule(response.data);
      setDraft(null);
    } catch (error) {
      setSaveError(reviewErrorMessage(error, "Não foi possível salvar a programação."));
    } finally {
      setSaving(false);
    }
  }

  const lastRun = canManage ? schedule?.lastRun : undefined;
  return <>
    <ExecutiveSection title="Revisão semanal de qualidade"
      subtitle="Cada responsável recebe no sino do Hub os registros atribuídos a ele que precisam de revisão."
      accent={aliareColors.green} icon={<EventRepeatOutlined />} compact
      action={canManage && <Button variant="outlined" size="small" disabled={!schedule}
        onClick={() => {
          if (!schedule) return;
          setSaveError("");
          setDraft({ enabled: schedule.enabled, time: schedule.time });
        }}>Programar notificação</Button>}
    >
      <KpiGrid sx={{ gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" } }}>
        <KpiCard density="compact" title="Meus registros para revisar" value={review?.pendingItems ?? "—"}
          subtitle={review ? `${review.issues} pendência(s) · Consultar minha fila` : "Consultar minha fila"}
          info="Um registro pode aparecer em mais de um card. Aqui, cada atendimento ou Task é contado uma vez."
          accent={aliareColors.info} onClick={() => showReview(true)} />
        <KpiCard density="compact" title="Próxima revisão" value={schedule?.nextDate ? dateLabel(schedule.nextDate) : schedule?.enabled === false ? "Pausada" : "—"}
          subtitle={schedule?.enabled ? `Sexta-feira às ${schedule.time} · horário de Brasília` : "Notificação semanal"}
          info="O backend verifica a fila após o horário programado da sexta-feira."
          accent={aliareColors.green} />
      </KpiGrid>
      {lastRun && <Stack direction="row" useFlexGap spacing={.75} sx={{ mt: 1.5, flexWrap: "wrap", alignItems: "center" }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>Última rodada · {dateLabel(lastRun.scheduledDate)}</Typography>
        <Chip size="small" label={`${lastRun.pendingItems} registros · ${lastRun.issues} pendências`} />
        <Chip size="small" label={`${lastRun.notifiedUsers} usuário(s) notificado(s)`} />
        {lastRun.undeliverable > 0 && <Chip size="small" color="warning" variant="outlined"
          label={`${lastRun.undeliverable} sem destinatário habilitado`} />}
      </Stack>}
      {lastRun && lastRun.undeliverable > 0 && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .6 }}>
        Confira o vínculo com o responsável no Movidesk e o acesso à Qualidade Operacional no cadastro de colaboradores.
      </Typography>}
      {(scheduleError || reviewError) && !open && <Alert severity="warning" sx={{ mt: 1.5 }}
        action={<Button size="small" color="inherit" onClick={() => setRefresh(value => value + 1)}>Tentar novamente</Button>}>
        {scheduleError || reviewError}
      </Alert>}
    </ExecutiveSection>

    <Drawer anchor="right" open={open} onClose={() => showReview(false)} slotProps={{ paper: { sx: detailDrawerPaperSx } }}>
      <DetailPanelHeader eyebrow="Qualidade Operacional" title="Minhas pendências"
        identifier={review ? `${review.pendingItems} registro(s) · ${review.issues} pendência(s)` : undefined}
        onClose={() => showReview(false)} />
      <Stack spacing={1.5} sx={{ px: .75, pb: 1 }}>
        <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={.75}>
          <TextField select fullWidth label="Tipo da pendência" size="small" value={issue}
            onChange={event => { setIssue(event.target.value); setPage(1); }}>
            <MenuItem value="">Todas as pendências</MenuItem>
            {[...new Set([...Object.keys(review?.issueCounts ?? {}), ...(issue ? [issue] : [])])].map(key =>
              <MenuItem key={key} value={key}>{issueLabels[key] ?? key} ({review?.issueCounts[key] ?? 0})</MenuItem>)}
          </TextField>
          <Button size="small" startIcon={<RefreshOutlined />} disabled={loading}
            onClick={() => setRefresh(value => value + 1)}>Atualizar</Button>
        </Stack>
        {loading ? <LinearProgress aria-label="Carregando suas pendências" /> : reviewError ? (
          <Alert severity="error">{reviewError}</Alert>
        ) : review?.items.length ? <>
          {review.items.map(item => (
            <Box key={`${item.source}:${item.id}`} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, p: 1.25 }}>
              <Button component={Link} size="small" variant="text"
                to={item.source === "MOVIDESK" ? `/tickets?movidesk=${item.id}` : `${workItemRoute(item.workItemType)}?task=${item.id}`}
                sx={{ justifyContent: "flex-start", textAlign: "left", textTransform: "none", p: 0, fontWeight: 800, overflowWrap: "anywhere" }}>
                {item.source === "MOVIDESK" ? "Atendimento" : "Task"} #{item.id} · {item.title}
              </Button>
              {item.client && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .35 }}>{item.client}</Typography>}
              <Stack direction="row" useFlexGap spacing={.5} sx={{ flexWrap: "wrap", mt: .8 }}>
                {item.issues.map(key => <Chip key={key} size="small" variant="outlined" label={issueLabels[key] ?? key} />)}
              </Stack>
            </Box>
          ))}
          {review.totalPages > 1 && <Pagination size="small" count={review.totalPages} page={review.page}
            onChange={(_, value) => setPage(value)} aria-label="Páginas das minhas pendências" />}
        </> : <Alert severity="success">{issue ? "Nenhum registro com essa pendência." : "Nenhum registro na sua fila de revisão."}</Alert>}
        <Typography variant="caption" color="text.secondary">
          A fila reflete os dados sincronizados do Movidesk e do Azure. Abra o registro para revisar cada sinalização.
        </Typography>
      </Stack>
    </Drawer>

    <Drawer anchor="right" open={Boolean(draft)} onClose={() => { if (!saving) setDraft(null); }}
      slotProps={{ paper: { sx: { ...detailDrawerPaperSx, width: { xs: "100%", sm: 480 } } } }}>
      <DetailPanelHeader eyebrow="Qualidade Operacional" title="Programar notificação" onClose={() => { if (!saving) setDraft(null); }} />
      {draft && <Stack component="form" onSubmit={save} spacing={1.5} sx={{ px: .75 }}>
        <FormControlLabel label="Enviar lembrete semanal no Hub"
          control={<Switch checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />} />
        <TextField label="Horário de sexta-feira" type="time" size="small" required value={draft.time}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 60 } }}
          onChange={event => setDraft({ ...draft, time: event.target.value })}
          helperText="Horário de Brasília" />
        {saveError && <Alert severity="error">{saveError}</Alert>}
        <Button variant="contained" type="submit" disabled={saving || !draft.time} sx={{ alignSelf: "flex-start" }}>
          {saving ? "Salvando…" : "Salvar programação"}
        </Button>
      </Stack>}
    </Drawer>
  </>;
}

import { DetailDrawer } from "./DetailDrawer";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Box, Button, Chip, LinearProgress, MenuItem, Pagination, Stack, Switch, TextField, Typography, FormControlLabel, useTheme } from "@mui/material";
import { EventRepeatOutlined, RefreshOutlined } from "@mui/icons-material";
import { isAxiosError } from "axios";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api, getApiErrorMessage } from "../services/api";
import { qualityDate } from "../features/operational-quality/qualityMetrics";
import { ExecutiveSection } from "./ExecutiveSection";
import { KpiCard } from "./KpiCard";
import { KpiGrid } from "./KpiGrid";

type Run = { scheduledDate: string; publishedAt: string; pendingItems: number; issues: number; undeliverable: number; notifiedUsers: number };
type Schedule = { enabled: boolean; time: string; days?: number[]; inherited?: boolean; timeZone: string; nextDate: string | null; lastRun?: Run | null };
type ReviewItem = { id: number; title: string; client: string | null; source: "MOVIDESK" | "AZURE"; workItemType: string; issues: string[] };
type Review = {
  pendingItems: number; issues: number; issueCounts: Record<string, number>; filteredTotal: number;
  page: number; totalPages: number; items: ReviewItem[];
};

const reviewRoute = "/workspace/data-quality/weekly-review";
const scheduleRoute = reviewRoute + "/schedule";
const myScheduleRoute = reviewRoute + "/my-schedule";
const weekdayNames = [
  { day: 1, short: "Seg", full: "Segunda-feira" },
  { day: 2, short: "Ter", full: "Terça-feira" },
  { day: 3, short: "Qua", full: "Quarta-feira" },
  { day: 4, short: "Qui", full: "Quinta-feira" },
  { day: 5, short: "Sex", full: "Sexta-feira" },
  { day: 6, short: "Sáb", full: "Sábado" },
  { day: 0, short: "Dom", full: "Domingo" },
];
const businessDays = [1, 2, 3, 4, 5];
type Frequency = "weekly" | "business" | "daily" | "custom";
type ScheduleDraft = { scope: "personal" | "team"; enabled: boolean; time: string; days: number[]; frequency: Frequency };

function describeDays(days: number[]) {
  const selected = weekdayNames.filter(item => days.includes(item.day));
  if (selected.length === 1) return selected[0].full;
  if (selected.length === 5 && businessDays.every(day => days.includes(day))) return "Dias úteis";
  if (selected.length === 7) return "Todos os dias";
  return selected.map(item => item.short).join(", ");
}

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
  const accent = useTheme().palette.mode === "dark" ? "#94baff" : "#385cae";
  const userId = user?.id;
  const canManage = user?.role === "ADMIN" || user?.role === "COORDENADOR";
  const [params, setParams] = useSearchParams();
  const open = params.get("review") === "mine";
  const [loadedReview, setLoadedReview] = useState<{ userId: number; review: Review } | null>(null);
  const review = loadedReview?.userId === userId ? loadedReview?.review : undefined;
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [teamSchedule, setTeamSchedule] = useState<Schedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewError, setReviewError] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [issue, setIssue] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setScheduleError("");
    setSchedule(null);
    setTeamSchedule(null);
    Promise.all([
      api.get<Schedule>(myScheduleRoute, { signal: controller.signal }),
      canManage ? api.get<Schedule>(scheduleRoute, { signal: controller.signal }) : null,
    ]).then(([mine, team]) => {
      if (!controller.signal.aborted) { setSchedule(mine.data); setTeamSchedule(team?.data ?? null); }
    })
      .catch(error => {
        if (!controller.signal.aborted) setScheduleError(reviewErrorMessage(error, "Não foi possível consultar a programação da revisão."));
      });
    return () => controller.abort();
  }, [userId, canManage, refresh]);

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
      if (value) {
        next.delete("issue");
        next.set("review", "mine");
      } else next.delete("review");
      return next;
    }, { replace: true });
  }

  function editSchedule(scope: ScheduleDraft["scope"]) {
    const source = scope === "team" ? teamSchedule : schedule;
    if (!source) return;
    const days = source.days?.length ? [...source.days] : [5];
    const frequency = days.length === 7 ? "daily" : days.length === 1 ? "weekly"
      : days.length === 5 && businessDays.every(day => days.includes(day)) ? "business" : "custom";
    setSaveError("");
    setDraft({ scope, enabled: source.enabled, time: source.time, days, frequency });
  }

  function changeFrequency(frequency: Frequency) {
    setDraft(previous => previous && {
      ...previous,
      frequency,
      days: frequency === "daily" ? [0,1,2,3,4,5,6] : frequency === "business" ? [...businessDays]
        : frequency === "weekly" ? [previous.days[0] ?? 5] : previous.days,
    });
  }

  async function save(reset = false) {
    if (!draft || (!reset && !draft.days.length) || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const response = reset ? await api.delete<Schedule>(myScheduleRoute)
        : await api.put<Schedule>(draft.scope === "team" ? scheduleRoute : myScheduleRoute, { enabled: draft.enabled, time: draft.time, days: draft.days });
      if (draft.scope === "personal") setSchedule(response.data);
      else { setTeamSchedule(response.data); setRefresh(value => value + 1); }
      setDraft(null);
    } catch (error) {
      setSaveError(reviewErrorMessage(error, "Não foi possível salvar a programação."));
    } finally {
      setSaving(false);
    }
  }

  const lastRun = canManage ? teamSchedule?.lastRun : undefined;
  return <>
    <ExecutiveSection title="Revisão semanal de qualidade"
      subtitle="Cada responsável recebe no sino do Hub os registros atribuídos a ele que precisam de revisão."
      accent={accent} icon={<EventRepeatOutlined />} appearance="neutral" compact
      action={<Stack direction="row" useFlexGap sx={{ gap: .75, flexWrap: "wrap" }}>
        {canManage && <Button size="small" disabled={!teamSchedule} onClick={() => editSchedule("team")}>Programação da equipe</Button>}
        <Button variant="outlined" color="info" size="small" disabled={!schedule}
        onClick={() => editSchedule("personal")}>Programar notificação</Button></Stack>}
    >
      <KpiGrid sx={{ gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" } }}>
        <KpiCard appearance="neutral" density="compact" title="Meus registros para revisar" value={review?.pendingItems ?? "—"}
          subtitle={review ? `${review.issues} pendência(s) · Consultar minha fila` : "Consultar minha fila"}
          info="Um registro pode aparecer em mais de um card. Aqui, cada atendimento ou Task é contado uma vez."
          accent={accent} onClick={() => showReview(true)} />
        <KpiCard appearance="neutral" density="compact" title="Minha próxima revisão" value={schedule?.nextDate ? qualityDate(schedule.nextDate) : schedule?.enabled === false ? "Pausada" : "—"}
          subtitle={schedule?.enabled ? `${describeDays(schedule.days?.length ? schedule.days : [5])} · ${schedule.time} · ${schedule.inherited ? "Agenda da equipe" : "Agenda pessoal"}` : "Notificações no Hub"}
          info="A fila é verificada nos dias selecionados, no horário de Brasília."
          accent={accent} />
      </KpiGrid>
      {lastRun && <Stack direction="row" useFlexGap spacing={.75} sx={{ mt: 1.5, flexWrap: "wrap", alignItems: "center" }}>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>Última rodada · {qualityDate(lastRun.scheduledDate)}</Typography>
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

    <DetailDrawer
      open={open}
      onClose={() => showReview(false)}
      eyebrow="Qualidade operacional"
      title="Minhas pendências"
      subtitle={review ? `${review.pendingItems} registro(s) · ${review.issues} pendência(s)` : undefined}
    >
      <Stack spacing={1.5}>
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
    </DetailDrawer>

    <DetailDrawer
      open={Boolean(draft)}
      onClose={() => { if (!saving) setDraft(null); }}
      eyebrow="Qualidade operacional"
      title={draft?.scope === "team" ? "Programação da equipe" : "Programar minha notificação"}
      compact
    >
      {draft && <Stack component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save(); }} spacing={2}>
        <Typography variant="body2" color="text.secondary">{draft.scope === "team"
          ? "Esta agenda se aplica aos usuários que seguem o padrão da equipe."
          : "Escolha quando receber no sino do Hub os atendimentos que você precisa revisar."}</Typography>
        <FormControlLabel label="Enviar lembretes no Hub"
          control={<Switch color="info" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked, days: draft.days.length ? draft.days : [5] })} />} />
        <TextField select disabled={!draft.enabled} label="Frequência" value={draft.frequency}
          onChange={event => changeFrequency(event.target.value as Frequency)}>
          <MenuItem value="weekly">Semanal · um dia por semana</MenuItem>
          <MenuItem value="business">Dias úteis · segunda a sexta</MenuItem>
          <MenuItem value="daily">Todos os dias</MenuItem>
          <MenuItem value="custom">Personalizado · escolher dias</MenuItem>
        </TextField>
        {draft.frequency === "weekly" && <TextField select disabled={!draft.enabled} label="Dia da semana" value={draft.days[0] ?? 5}
          onChange={event => setDraft({ ...draft, days: [Number(event.target.value)] })}>
          {weekdayNames.map(day => <MenuItem key={day.day} value={day.day}>{day.full}</MenuItem>)}
        </TextField>}
        {draft.frequency === "custom" && <Box component="fieldset" disabled={!draft.enabled} sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
          <Typography component="legend" variant="body2" sx={{ fontWeight: 800, mb: .9 }}>Dias de envio</Typography>
          <Stack direction="row" useFlexGap spacing={.65} sx={{ flexWrap: "wrap" }}>
            {weekdayNames.map(day => {
              const selected = draft.days.includes(day.day);
              return <Button key={day.day} color="info" variant={selected ? "contained" : "outlined"} aria-pressed={selected}
                aria-label={day.full} sx={{ minWidth: 44, px: .8 }}
                onClick={() => setDraft({ ...draft, days: selected ? draft.days.filter(value => value !== day.day) : [...draft.days, day.day] })}>
                {day.short}
              </Button>;
            })}
          </Stack>
          {!draft.days.length && <Typography role="status" variant="caption" color="error.main" sx={{ display: "block", mt: .6 }}>
            Selecione ao menos um dia.
          </Typography>}
        </Box>}
        <TextField label="Horário de envio" disabled={!draft.enabled} type="time" required value={draft.time}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 60 } }}
          onChange={event => setDraft({ ...draft, time: event.target.value })}
          helperText="Horário de Brasília" />
        <Typography role="status" variant="body2">{!draft.enabled ? "Lembretes pausados." : draft.days.length && draft.time
          ? `${describeDays(draft.days)} às ${draft.time}, no horário de Brasília.` : "Escolha os dias e o horário de envio."}</Typography>
        {draft.scope === "personal" && schedule?.inherited === false && <Button disabled={saving} onClick={() => void save(true)}
          sx={{ alignSelf: "flex-start" }}>Voltar à programação da equipe</Button>}
        {saveError && <Alert severity="error">{saveError}</Alert>}
        <Button color="info" variant="contained" type="submit" disabled={saving || !draft.time || !draft.days.length} sx={{ alignSelf: "flex-start" }}>
          {saving ? "Salvando…" : "Salvar programação"}
        </Button>
      </Stack>}
    </DetailDrawer>
  </>;
}

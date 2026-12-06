import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Chip, Divider, MenuItem,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import { FileDownloadOutlined, ExpandMoreOutlined, QueryStatsOutlined, SensorsOutlined } from "@mui/icons-material";
import { useEffect, useState } from "react";
import { useVisiblePolling } from "../hooks/useVisiblePolling";
import { api, getApiErrorMessage } from "../services/api";
import {
  coordinationPeriodOptions, coordinationPresetRange, coordinationRangeDays, formatCoordinationRange,
} from "../utils/coordinationPeriod";
import { downloadReport, reportErrorMessage } from "../utils/reportDownload";
import { ContentState } from "./ContentState";
import { DetailDrawer } from "./DetailDrawer";
import { ExecutiveSection } from "./ExecutiveSection";

type User = { id: number; name: string; username: string };
type CurrentUsage = { user: User; routine: string; platform: string; observedAt: string };
type UsageSummary = {
  user: User;
  days: number;
  routines: number;
  lastSeenAt: string;
  activeMilliseconds: number;
};
type UsageDetail = {
  workDay: string;
  routine: string;
  clientType: string;
  firstSeenAt: string;
  lastSeenAt: string;
  activeMilliseconds: number;
};
type UsageReport = {
  users: User[];
  current: CurrentUsage[];
  activity: UsageSummary[];
  details: UsageDetail[];
  trackingSince: string | null;
};

const presets = coordinationPeriodOptions.filter(([key]) => ["30d", "month", "lastMonth", "custom"].includes(key));
type Preset = (typeof presets)[number][0];
const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const time = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", timeStyle: "short" });
const calendarDay = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "short", year: "numeric" });
const dateLabel = (value: string) => value.split("-").reverse().join("/");

function duration(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1_000);
  if (seconds < 60) return seconds === 0 && milliseconds > 0 ? "< 1 s" : `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function HubUsagePanel() {
  const [preset, setPreset] = useState<Preset>("30d");
  const [customRange, setCustomRange] = useState(() => coordinationPresetRange("30d"));
  const [userId, setUserId] = useState("");
  const [detailUser, setDetailUser] = useState<User | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; data?: UsageReport; error?: string }>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const range = preset === "custom" ? customRange : coordinationPresetRange(preset);
  const { startDate, endDate } = range;
  const validRange = coordinationRangeDays(range) > 0;
  const key = `${startDate}/${endDate}/${userId}`;
  const response = snapshot?.key === key ? snapshot : undefined;
  const report = response?.error ? undefined : response?.data;
  const params = { from: startDate, to: endDate, userId: userId || undefined };

  useEffect(() => {
    if (!validRange) return;
    const controller = new AbortController();
    void api.get<UsageReport>("/hub-usage/report", {
      params: { from: startDate, to: endDate, userId: userId || undefined },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setSnapshot({ key, data });
    }).catch(error => {
      if (!controller.signal.aborted) setSnapshot(previous => ({
        key, data: previous?.data, error: getApiErrorMessage(error, "Falha ao consultar o uso do Hub."),
      }));
    });
    return () => controller.abort();
  }, [startDate, endDate, userId, key, validRange, refresh]);

  useVisiblePolling(() => setRefresh(value => value + 1), 45_000);

  async function exportWorkbook() {
    setExporting(true);
    setExportError("");
    try {
      await downloadReport("/hub-usage/report.xlsx", params, `uso-do-hub-${startDate}-${endDate}.xlsx`);
    } catch (error) {
      setExportError(await reportErrorMessage(error));
    } finally {
      setExporting(false);
    }
  }

  const totalTime = report?.activity.reduce((total, row) => total + row.activeMilliseconds, 0);

  return (
    <Stack spacing={2}>
      <ExecutiveSection title="Relatório de uso" subtitle="Horário de Brasília" icon={<QueryStatsOutlined />}
        appearance="neutral" action={<Button startIcon={<FileDownloadOutlined />} variant="outlined"
          disabled={exporting || !report?.activity.length} onClick={() => void exportWorkbook()}>
          {exporting ? "Exportando..." : "Exportar Excel"}
        </Button>}>
        <Box sx={{
          display: "grid", gap: 1.25,
          gridTemplateColumns: { xs: "1fr", sm: "minmax(155px, .8fr) minmax(185px, 1fr)", lg: preset === "custom"
            ? "minmax(155px, .7fr) minmax(185px, 1fr) repeat(2, minmax(145px, .65fr))"
            : "minmax(155px, .7fr) minmax(185px, 1fr)" },
          maxWidth: preset === "custom" ? "none" : 610,
        }}>
          <TextField id="hub-usage-period" select size="small" label="Período" value={preset}
            onChange={event => {
              const next = event.target.value as Preset;
              if (next === "custom") setCustomRange(range);
              setPreset(next);
            }}>
            {presets.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <TextField id="hub-usage-user" select size="small" label="Usuário" value={userId}
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
            onChange={event => setUserId(event.target.value)}>
            <MenuItem value="">Todos os usuários</MenuItem>
            {snapshot?.data?.users.map(user => <MenuItem key={user.id} value={String(user.id)}>{user.name} · {user.username}</MenuItem>)}
          </TextField>
          {preset === "custom" && <>
            <TextField id="hub-usage-from" size="small" type="date" label="Data inicial" value={startDate}
              onChange={event => setCustomRange(current => ({ ...current, startDate: event.target.value }))}
              slotProps={{ inputLabel: { shrink: true } }} />
            <TextField id="hub-usage-to" size="small" type="date" label="Data final" value={endDate}
              onChange={event => setCustomRange(current => ({ ...current, endDate: event.target.value }))}
              slotProps={{ inputLabel: { shrink: true } }} />
          </>}
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .9 }}>
          {validRange ? formatCoordinationRange(range) : "Informe um intervalo de datas válido."}
        </Typography>
        {exportError && <Alert severity="error" sx={{ mt: 1.25 }}>{exportError}</Alert>}
      </ExecutiveSection>

      {validRange && !response && <ContentState kind="loading" title="Carregando relatório de uso" />}
      {response?.error && <ContentState kind="error" title="Uso do Hub indisponível" description={response.error}
        onRetry={() => setRefresh(value => value + 1)} />}
      {validRange && report && <>
        <ExecutiveSection title={`Em uso agora (${report.current.length})`} icon={<SensorsOutlined />} appearance="neutral"
          subtitle="Presença recente no navegador ou no aplicativo Desktop.">
          {report.current.length ? <Box sx={{
            display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0,1fr))", xl: "repeat(3, minmax(0,1fr))" },
          }}>
            {report.current.map(item => <Box key={item.user.id} sx={{
              p: 1.25, border: "1px solid", borderColor: "divider", borderRadius: 2, minWidth: 0, overflowWrap: "anywhere",
            }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{item.user.name}</Typography>
                <Chip size="small" label={item.platform} variant="outlined" />
              </Stack>
              <Typography variant="body2">{item.routine}</Typography>
              <Typography variant="caption" color="text.secondary">Último sinal às {time.format(new Date(item.observedAt))}</Typography>
            </Box>)}
          </Box> : <Typography variant="body2" color="text.secondary">Nenhum usuário ativo neste momento.</Typography>}
        </ExecutiveSection>

        <ExecutiveSection title="Histórico por usuário" appearance="neutral"
          subtitle={report.activity.length > 0 && report.trackingSince && report.trackingSince > startDate
            ? `Coleta iniciada em ${dateLabel(report.trackingSince)}.` : undefined}>
          {report.activity.length ? <>
            <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", mb: 1.25 }}>
              <Chip variant="outlined" label={`${report.activity.length} ${report.activity.length === 1 ? "usuário no período" : "usuários no período"}`} />
              <Chip variant="outlined" label={`${duration(totalTime ?? 0)} de atividade no período`} />
            </Stack>
            <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
              <Table size="small" aria-label="Histórico de uso do Hub por usuário">
                <TableHead><TableRow>
                  <TableCell>Usuário</TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>Dias</TableCell>
                  <TableCell align="right">Tempo ativo</TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>Rotinas</TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", md: "table-cell" } }}>Último registro</TableCell>
                </TableRow></TableHead>
                <TableBody>{report.activity.map(row => <TableRow hover key={row.user.id}>
                  <TableCell component="th" scope="row">
                    <Button onClick={() => setDetailUser(row.user)} aria-label={`Ver dias e rotinas de ${row.user.name}`}
                      sx={{ px: 0, py: .25, textAlign: "left", overflowWrap: "anywhere" }}>{row.user.name}</Button>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", overflowWrap: "anywhere" }}>{row.user.username}</Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>{row.days}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    {duration(row.activeMilliseconds)}
                    <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "block", sm: "none" } }}>
                      {row.days} {row.days === 1 ? "dia" : "dias"}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", sm: "table-cell" } }}>{row.routines}</TableCell>
                  <TableCell align="right" sx={{ display: { xs: "none", md: "table-cell" } }}>{dateTime.format(new Date(row.lastSeenAt))}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </TableContainer>
          </> : <ContentState kind="empty" title="Nenhum uso registrado no período" minHeight={124}
            description={report.trackingSince ? `Primeiro registro monitorado em ${dateLabel(report.trackingSince)}.`
              : "Os registros aparecerão quando os usuários acessarem esta versão do Hub."} />}
        </ExecutiveSection>
      </>}
      <Typography variant="caption" color="text.secondary" sx={{ px: .5 }}>
        Tempo estimado com o Hub em foco. A contagem pausa em segundo plano ou após cinco minutos sem interação.
      </Typography>
      {detailUser && <UsageDetails key={`${detailUser.id}/${startDate}/${endDate}`} user={detailUser} from={startDate} to={endDate}
        onClose={() => setDetailUser(null)} />}
    </Stack>
  );
}

function UsageDetails({ user, from, to, onClose }: { user: User; from: string; to: string; onClose: () => void }) {
  const [details, setDetails] = useState<UsageDetail[]>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void api.get<UsageReport>("/hub-usage/report", { params: { from, to, userId: user.id }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setDetails(data.details); })
      .catch(cause => { if (!controller.signal.aborted) setError(getApiErrorMessage(cause, "Falha ao consultar o histórico.")); });
    return () => controller.abort();
  }, [from, to, refresh, user.id]);

  const byDay = new Map<string, UsageDetail[]>();
  for (const row of details ?? []) {
    const day = byDay.get(row.workDay);
    if (day) day.push(row);
    else byDay.set(row.workDay, [row]);
  }

  return (
    <DetailDrawer open onClose={onClose} title={user.name} eyebrow="Dias e rotinas"
      subtitle={formatCoordinationRange({ startDate: from, endDate: to })}>
      {error ? <ContentState kind="error" description={error} onRetry={() => {
        setError("");
        setRefresh(value => value + 1);
      }} /> : !details ? <ContentState kind="loading" title="Carregando dias e rotinas" />
        : !details.length ? <ContentState kind="empty" title="Nenhum dia de uso neste período" />
        : <Stack spacing={1}>
          {[...byDay].map(([day, rows]) => <Accordion key={day} disableGutters elevation={0}
            sx={{ border: "1px solid", borderColor: "divider", borderRadius: "var(--hub-radius-md)", "&::before": { display: "none" } }}>
            <AccordionSummary id={`hub-usage-day-${day}`} aria-controls={`hub-usage-routines-${day}`} expandIcon={<ExpandMoreOutlined />}>
              <Stack direction="row" spacing={1} sx={{ width: "100%", alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{calendarDay.format(new Date(day))}</Typography>
                <Chip size="small" variant="outlined" label={duration(rows.reduce((total, row) => total + row.activeMilliseconds, 0))} />
              </Stack>
            </AccordionSummary>
            <AccordionDetails>
              <Stack divider={<Divider />} spacing={1}>
                {rows.map(row => <Stack key={`${row.routine}/${row.clientType}`} direction="row"
                  spacing={1.25} sx={{ alignItems: "center", justifyContent: "space-between", overflowWrap: "anywhere" }}>
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 750 }}>{row.routine}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {row.clientType} · {time.format(new Date(row.firstSeenAt))} a {time.format(new Date(row.lastSeenAt))}
                    </Typography>
                  </Box>
                  <Typography variant="body2" sx={{ flexShrink: 0 }}>{duration(row.activeMilliseconds)}</Typography>
                </Stack>)}
              </Stack>
            </AccordionDetails>
          </Accordion>)}
        </Stack>}
    </DetailDrawer>
  );
}

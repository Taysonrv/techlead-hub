import { AddOutlined, CalendarMonthOutlined, ChevronLeft, ChevronRight, DarkModeOutlined, DeleteOutlineOutlined, DownloadOutlined, LightModeOutlined, OpenInNewOutlined, SearchOutlined, VideoCallOutlined } from "@mui/icons-material";
import { Alert, Autocomplete, Badge, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, InputAdornment, List, ListItemButton, ListItemText, MenuItem, Paper, Popover, Stack, TextField, Typography } from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type Ref } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, getApiErrorMessage } from "../services/api";
import { aliareColors } from "../theme/theme";
import { useColorMode } from "../context/ColorModeContext";
import { WorkspaceShortcuts } from "./WorkspaceShortcuts";
import { DesktopFullscreenButton } from "./DesktopFullscreenButton";
import { TopBarActionButton } from "./TopBarActionButton";

type SearchItem = {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  path: string;
  details?: { openedAt?: string; owner?: string | null; taskNumber?: number | null; taskState?: string | null; deliveredVersion?: string | null };
};
function resultGroup(item: SearchItem) {
  if (item.id.startsWith("ticket-")) return "Atendimentos";
  if (item.id.startsWith("problem-")) return "Problemas conhecidos";
  if (item.id.startsWith("task-")) return item.path.startsWith("/evolucoes") || /evolu/i.test(item.type) ? "Evoluções" : "Outras tarefas";
  if (item.type === "Cliente") return "Clientes";
  if (item.type === "Versão") return "Versões";
  return "Navegação";
}
type CalendarPerson = { id: number; name: string; username: string; email: string | null; role: string };
type CalendarMeeting = {
  id:number; title:string; description:string|null; startAt:string; endAt:string; timezone:string; reminderMinutes:number;
  location:string|null; meetingUrl:string|null; externalAttendees:string[]; status:string;
  createdBy:CalendarPerson; participants:CalendarPerson[]; canManage:boolean;
};
type CalendarEvent = { day?:string; risk?:string; id: string; date: string; kind: string; title: string; subtitle: string; path: string; meeting?: CalendarMeeting };
type MeetingForm = { title:string; startAt:string; endAt:string; reminderMinutes:number; participantIds:number[]; externalAttendees:string; location:string; meetingUrl:string; description:string };
type Holiday = { date: string; name: string };
type CalendarWeather = {
  configured: boolean;
  provider?:string;
  city: string | null;
  location: string | null;
  days: Array<{ date: string; condition: string; iconUrl: string; minC: number; maxC: number; chanceOfRain: number|null }>;
};
type DesktopUpdateState = { status: "idle" | "disabled" | "checking" | "available" | "not-available" | "downloading" | "downloaded" | "error"; availableVersion: string | null; percent?: number; message?: string | null };

const deliveryColors:Record<string,string> = {safe:"#19ad7d",soon:"#e0b414",today:"#ed832b",overdue:"#e34252",agreed:"#388ff5",promise:"#a274e9"};
const legend:Record<string,string> = {safe:"No prazo",soon:"Até 2 dias",today:"Hoje",overdue:"Vencido",agreed:"Combinado",promise:"Promessa"};
const eventColor = (item:CalendarEvent) => deliveryColors[item.kind] || deliveryColors[item.risk||""] || "text.secondary";
const eventDay = (item:CalendarEvent) => item.day || dateKey(new Date(item.date));
export function GlobalTopBar({ controlsRef,compact=false }: { controlsRef?: Ref<HTMLDivElement>; compact?:boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { mode, toggleMode } = useColorMode();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const [filter, setFilter] = useState("Todos");
  const groups = useMemo(() => [...new Set(results.map(resultGroup))], [results]);
  const visibleResults = filter === "Todos" ? results : results.filter(r => resultGroup(r) === filter);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [calendarAnchor, setCalendarAnchor] = useState<HTMLElement | null>(null);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [calendarVersion, setCalendarVersion] = useState(0);
  const [weatherCityInput, setWeatherCityInput] = useState("");
  const [calendarWeather, setCalendarWeather] = useState<CalendarWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherSaving, setWeatherSaving] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [meetingParticipants, setMeetingParticipants] = useState<CalendarPerson[]>([]);
  const [meetingDialogOpen, setMeetingDialogOpen] = useState(false);
  const [cancelMeetingDialogOpen, setCancelMeetingDialogOpen] = useState(false);
  const [meetingSaving, setMeetingSaving] = useState(false);
  const [meetingError, setMeetingError] = useState("");
  const [editingMeeting, setEditingMeeting] = useState<CalendarMeeting | null>(null);
  const [meetingForm, setMeetingForm] = useState<MeetingForm>(() => defaultMeetingForm(dateKey(new Date())));
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const openingMeetingIdRef = useRef<number | null>(null);
  const [updateState, setUpdateState] = useState<DesktopUpdateState | null>(null);


  useEffect(() => {
    const updates = window.techLeadHub?.updates;
    if (!updates) return;
    void updates.getState().then(setUpdateState).catch(() => undefined);
    return updates.onStateChange(setUpdateState);
  }, []);

  async function handleUpdateAction() {
    const updates = window.techLeadHub?.updates;
    if (!updates || !updateState) return;
    if (updateState.status === "available") await updates.download().catch(() => undefined);
    else if (updateState.status === "downloaded") await updates.install().catch(() => undefined);
  }

  useEffect(() => {
    if(compact)return;
    const onCommandPalette = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
        window.setTimeout(() => searchInputRef.current?.focus(), 120);
      }
    };
    window.addEventListener("keydown", onCommandPalette);
    return () => window.removeEventListener("keydown", onCommandPalette);
  }, [compact]);

  useEffect(() => {
    const closeSearchOnOutsideClick = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !searchContainerRef.current?.contains(event.target)) {
        setQuery("");
        setResults([]);
        setSearchError("");
      }
    };
    document.addEventListener("pointerdown", closeSearchOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeSearchOnOutsideClick);
  }, []);

  useEffect(() => {
    setFilter("Todos");
    if (query.trim().length < 2) { setResults([]); setSearching(false); setSearchError(""); return; }
    const controller = new AbortController();
    setResults([]);
    setSearching(true);
    setSearchError("");
    const timer = window.setTimeout(async () => {
      try {
        const response = await api.get<{ items: SearchItem[] }>("/global/search", { params: { q: query.trim() }, signal: controller.signal });
        if (!controller.signal.aborted) setResults(response.data.items);
      } catch {
        if (!controller.signal.aborted) setSearchError("Não foi possível realizar a pesquisa. Tente novamente.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const refresh=()=>setCalendarVersion(n=>n+1);
    window.addEventListener("hub:implementation-refresh",refresh);
    return ()=>window.removeEventListener("hub:implementation-refresh",refresh);
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    const start = new Date(month.getFullYear(), month.getMonth(), 1);
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    void api.get<{ events: CalendarEvent[]; holidays: Holiday[] }>("/global/calendar", { signal:controller.signal, params: { start: start.toISOString(), end: end.toISOString() } })
      .then((response) => { setEvents(response.data.events); setHolidays(response.data.holidays); })
      .catch(() => { if(!controller.signal.aborted){setEvents([]); setHolidays([]);} });
    return ()=>controller.abort();
  }, [month, calendarVersion]);

  const loadCalendarWeather = useCallback(async () => {
    setWeatherLoading(true);
    setWeatherError("");
    try {
      const response = await api.get<CalendarWeather>("/global/calendar/weather");
      setCalendarWeather(response.data);
      setWeatherCityInput(response.data.city ?? "");
    } catch (error) {
      setCalendarWeather(null);
      setWeatherError(getApiErrorMessage(error, "Não foi possível carregar a previsão."));
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    if (calendarAnchor) void loadCalendarWeather();
  }, [calendarAnchor, loadCalendarWeather]);

  async function saveWeatherCity() {
    setWeatherSaving(true);
    setWeatherError("");
    try {
      await api.put("/global/calendar/weather/location", { city: weatherCityInput.trim() });
      await loadCalendarWeather();
    } catch (error) {
      setWeatherError(getApiErrorMessage(error, "Não foi possível salvar a cidade."));
    } finally {
      setWeatherSaving(false);
    }
  }

  const days = useMemo(() => calendarDays(month), [month]);
  const weatherByDate = useMemo(() => new Map((calendarWeather?.days ?? []).map((day) => [day.date, day])), [calendarWeather]);
  const selectedEvents = events.filter((item) => eventDay(item) === selectedDate);
  const selectedHoliday = holidays.find((item) => holidayDateKey(item.date) === selectedDate);
  const selectedWeather = weatherByDate.get(selectedDate);

  const ensureMeetingParticipants = useCallback(async () => {
    if (meetingParticipants.length) return;
    try {
      const response = await api.get<{ participants: CalendarPerson[] }>("/global/calendar/participants");
      setMeetingParticipants(response.data.participants ?? []);
    } catch {
      setMeetingParticipants([]);
    }
  }, [meetingParticipants.length]);

  function openCreateMeeting(date = selectedDate) {
    setEditingMeeting(null);
    setMeetingError("");
    setMeetingForm(defaultMeetingForm(date));
    setCalendarAnchor(null);
    setMeetingDialogOpen(true);
    void ensureMeetingParticipants();
  }

  const openMeeting = useCallback((meeting: CalendarMeeting) => {
    setEditingMeeting(meeting);
    setMeetingError("");
    setMeetingForm({
      title: meeting.title,
      startAt: dateTimeLocal(new Date(meeting.startAt)),
      endAt: dateTimeLocal(new Date(meeting.endAt)),
      reminderMinutes: meeting.reminderMinutes ?? 15,
      participantIds: meeting.participants.map((person) => person.id),
      externalAttendees: meeting.externalAttendees.join(", "),
      location: meeting.location ?? "",
      meetingUrl: meeting.meetingUrl ?? "",
      description: meeting.description ?? "",
    });
    setCalendarAnchor(null);
    setMeetingDialogOpen(true);
    void ensureMeetingParticipants();
  }, [ensureMeetingParticipants]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const meetingId = Number(params.get("meeting"));
    if (!Number.isSafeInteger(meetingId) || meetingId <= 0 || openingMeetingIdRef.current === meetingId) return;

    openingMeetingIdRef.current = meetingId;
    void api.get<{ meeting: CalendarMeeting }>(`/global/calendar/meetings/${meetingId}`)
      .then((response) => {
        openMeeting(response.data.meeting);
        const next = new URLSearchParams(location.search);
        next.delete("meeting");
        navigate(
          { pathname: location.pathname, search: next.toString() ? `?${next.toString()}` : "" },
          { replace: true },
        );
      })
      .catch((error) => {
        console.warn("[calendar] Não foi possível abrir a reunião da notificação:", error);
        setMeetingError(getApiErrorMessage(error, "Não foi possível abrir a reunião."));
        setMeetingDialogOpen(true);
      })
      .finally(() => {
        openingMeetingIdRef.current = null;
      });
  }, [location.pathname, location.search, navigate, openMeeting]);


  async function saveMeeting() {
    setMeetingSaving(true);
    setMeetingError("");
    try {
      const startAt = new Date(meetingForm.startAt);
      const endAt = new Date(meetingForm.endAt);
      if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime())) {
        setMeetingError("Informe data e horário válidos.");
        return;
      }
      const payload = {
        title: meetingForm.title,
        description: meetingForm.description,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        timezone: "America/Sao_Paulo",
        reminderMinutes: meetingForm.reminderMinutes,
        location: meetingForm.location,
        meetingUrl: meetingForm.meetingUrl,
        participantIds: meetingForm.participantIds,
        externalAttendees: meetingForm.externalAttendees.split(/[;,\n]/).map((value) => value.trim()).filter(Boolean),
      };
      const response = editingMeeting
        ? await api.put<{ meeting: CalendarMeeting }>(`/global/calendar/meetings/${editingMeeting.id}`, payload)
        : await api.post<{ meeting: CalendarMeeting }>("/global/calendar/meetings", payload);
      const saved = response.data.meeting;
      const savedDate = new Date(saved.startAt);
      setSelectedDate(dateKey(savedDate));
      setMonth(new Date(savedDate.getFullYear(), savedDate.getMonth(), 1));
      setCancelMeetingDialogOpen(false);
      setMeetingDialogOpen(false);
      setEditingMeeting(null);
      setCalendarVersion((value) => value + 1);
      window.dispatchEvent(new Event("techlead-hub:notifications-refresh"));
    } catch (requestError) {
      setMeetingError(getApiErrorMessage(requestError, "Não foi possível salvar a reunião."));
    } finally {
      setMeetingSaving(false);
    }
  }

  async function cancelMeeting() {
    if (!editingMeeting?.canManage) return;
    setMeetingSaving(true);
    setMeetingError("");
    try {
      await api.delete(`/global/calendar/meetings/${editingMeeting.id}`);
      setCancelMeetingDialogOpen(false);
      setMeetingDialogOpen(false);
      setEditingMeeting(null);
      setCalendarVersion((value) => value + 1);
    } catch (requestError) {
      setCancelMeetingDialogOpen(false);
      setMeetingError(getApiErrorMessage(requestError, "Não foi possível cancelar a reunião."));
    } finally {
      setMeetingSaving(false);
    }
  }

  function downloadMeetingInvite(meeting: CalendarMeeting) {
    const escapeIcs = (value: string) => value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    const utc = (value: string) => new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const attendees = [
      ...meeting.participants.filter((person) => person.email).map((person) => `ATTENDEE;CN=${escapeIcs(person.name)}:mailto:${person.email}`),
      ...meeting.externalAttendees.map((email) => `ATTENDEE:mailto:${email}`),
    ];
    const body = [
      "BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//TechLead Hub//Calendar//PT-BR","CALSCALE:GREGORIAN","METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:techlead-hub-meeting-${meeting.id}@local`,
      `DTSTAMP:${utc(new Date().toISOString())}`,
      `DTSTART:${utc(meeting.startAt)}`,
      `DTEND:${utc(meeting.endAt)}`,
      `SUMMARY:${escapeIcs(meeting.title)}`,
      meeting.description ? `DESCRIPTION:${escapeIcs(meeting.description)}` : "",
      meeting.location ? `LOCATION:${escapeIcs(meeting.location)}` : "",
      meeting.meetingUrl ? `URL:${meeting.meetingUrl}` : "",
      ...attendees,
      "BEGIN:VALARM",
      `TRIGGER:-PT${meeting.reminderMinutes ?? 15}M`,
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcs(`Lembrete: ${meeting.title}`)}`,
      "END:VALARM",
      "END:VEVENT","END:VCALENDAR",
    ].filter(Boolean).join("\r\n");
    const blob = new Blob([body], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${meeting.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0,60) || "reuniao"}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function go(path: string) { setQuery(""); setResults([]); setCalendarAnchor(null); navigate(path); }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && visibleResults[0]) go(visibleResults[0].path);
    if (event.key === "Escape") { setQuery(""); setResults([]); searchInputRef.current?.blur(); }
  }

  return (
    <Box component="header" sx={{ position: "relative", zIndex: (theme) => theme.zIndex.appBar, minWidth: 0 }}>
      <Box sx={{ display: "grid", gridTemplateColumns: compact ? "auto" : { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) auto" }, alignItems: "center", gap: { xs: 1, md: 2 } }}>
        {!compact && <Box ref={searchContainerRef} sx={{ position: "relative", width: "100%", maxWidth: 740, minWidth: 0 }}>
          <TextField id="global-search" inputRef={searchInputRef} fullWidth size="small" value={query}
            onChange={(event) => setQuery(event.target.value)} onKeyDown={handleSearchKeyDown} placeholder="Buscar cliente, ticket, tarefa, problema conhecido ou rotina"
            slotProps={{
              htmlInput: { "aria-label": "Busca global do Hub" },
              input: {
                startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment>,
                endAdornment: searching ? <CircularProgress size={16} /> : <Box component="kbd" sx={{
                  display: { xs: "none", sm: "inline" }, px: .7, py: .25, border: "1px solid", borderColor: "divider",
                  borderRadius: 1, color: "text.secondary", fontSize: ".68rem", fontWeight: 750, whiteSpace: "nowrap",
                }}>Ctrl K</Box>,
                sx: { height: { xs: 42, sm: 46 }, bgcolor: "background.paper", borderRadius: "var(--hub-radius-md)" },
              },
            }} data-accessibility-patched="global-search" />
          {query.trim().length >= 2 && (
            <Paper elevation={8} sx={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, maxHeight: "min(430px, 60dvh)", overflowY: "auto", border: "1px solid", borderColor: "divider", zIndex: 20 }}>
              {groups.length > 1 && <Stack direction="row" role="group" aria-label="Filtrar resultados da busca"
                sx={{ gap: .7, p: 1.25, flexWrap: "wrap", position: "sticky", top: 0, zIndex: 1, bgcolor: "background.paper", borderBottom: "1px solid", borderColor: "divider" }}>
                {["Todos", ...groups].map(group => <Chip key={group} size="small" label={group}
                  aria-pressed={filter === group} onClick={e => {
                    setFilter(group);
                    e.currentTarget.closest(".MuiPaper-root")?.scrollTo(0, 0);
                  }} color={filter === group ? "primary" : "default"} variant={filter === group ? "filled" : "outlined"} />)}
              </Stack>}
              {results.length ? <List dense disablePadding>{visibleResults.map((item) => {
                const group = resultGroup(item);
                const accent = group === "Atendimentos" ? "info.main" : group === "Evoluções" ? "success.main"
                  : group === "Problemas conhecidos" ? "warning.main" : "text.secondary";
                const details = item.details ? [
                  item.details.openedAt && `Aberto ${new Date(item.details.openedAt).toLocaleDateString("pt-BR")}`,
                  item.details.owner && `Resp. ${item.details.owner}`,
                  item.details.taskNumber && `Task #${item.details.taskNumber}${item.details.taskState ? ` · ${item.details.taskState}` : ""}`,
                  item.details.deliveredVersion && `Versão entregue ${item.details.deliveredVersion}`,
                ].filter(Boolean).join(" · ") : "";
                return <ListItemButton key={item.id} onClick={() => go(item.path)} sx={{ py: .85, gap: 1, alignItems: "flex-start", borderBottom: "1px solid", borderColor: "divider", "&:last-child": { borderBottom: 0 }, flexDirection: { xs: "column", sm: "row" } }}>
                  <Box sx={{ width: { sm: 110 }, flexShrink: 0, pt: .15, display: "flex", gap: .8, alignItems: "flex-start" }}>
                    <Box aria-hidden sx={{ width: 7, height: 7, mt: .6, borderRadius: "50%", flexShrink: 0, bgcolor: accent }} />
                    <Typography variant="caption" sx={{ fontWeight: 750, lineHeight: 1.4 }}>
                      {item.type === "Ticket" ? "Atendimento" : item.type}
                    </Typography>
                  </Box>
                  <ListItemText
                    primary={item.title}
                    secondary={<Box component="span" sx={{ minWidth: 0, display: "block" }}>
                      <Typography component="span" variant="caption" noWrap sx={{ display: "block", fontSize: ".7rem", color: "text.secondary" }}>{item.subtitle}</Typography>
                      {details && <Typography component="span" variant="caption" noWrap title={details} sx={{ display: "block", fontSize: ".66rem", lineHeight: 1.3, color: "text.secondary", opacity: .82 }}>{details}</Typography>}
                    </Box>}
                    sx={{ m: 0, minWidth: 0, width: "100%" }}
                    slotProps={{ primary: { title: item.title, sx: { fontSize: ".82rem", fontWeight: 700, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } } }}
                  />
                </ListItemButton>;
              })}</List> : !searching && <Typography variant="body2" color={searchError ? "error" : "text.secondary"} sx={{ p: 2 }}>{searchError || "Nenhum resultado encontrado."}</Typography>}
            </Paper>
          )}
        </Box>}
        <Box role="group" aria-label="Ações do Hub" sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: { xs: .5, sm: .75 }, minWidth: 0 }}>
          {!compact && <WorkspaceShortcuts />}
          <DesktopFullscreenButton />
          <TopBarActionButton
            title={mode === "dark" ? "Usar modo claro" : "Usar modo escuro"}
            aria-label={mode === "dark" ? "Ativar modo claro" : "Ativar modo escuro"}
            onClick={toggleMode}
          >
            {mode === "dark" ? <LightModeOutlined /> : <DarkModeOutlined />}
          </TopBarActionButton>
          <TopBarActionButton title="Calendário e reuniões" aria-label="Abrir calendário e reuniões" aria-haspopup="dialog"
            aria-expanded={Boolean(calendarAnchor)} active={Boolean(calendarAnchor)}
            onClick={(event: MouseEvent<HTMLElement>) => { setSelectedDate(dateKey(new Date())); setCalendarAnchor(event.currentTarget); }}>
            <Badge color="success" variant={events.length ? "dot" : "standard"}><CalendarMonthOutlined /></Badge>
          </TopBarActionButton>
          <Box ref={controlsRef} sx={{ display: "contents" }} />
        </Box>
      </Box>

      {updateState && ["available", "downloading", "downloaded"].includes(updateState.status) && (
        <Alert
          severity={updateState.status === "downloaded" ? "success" : "info"}
          variant="outlined"
          sx={{ mt: 1, maxWidth: 740, minWidth: 0, borderRadius: 2, py: .25, flexWrap: "wrap" }}
          action={
            updateState.status === "available" || updateState.status === "downloaded"
              ? <Button size="small" color="inherit" onClick={() => void handleUpdateAction()}>{updateState.status === "downloaded" ? "Instalar e reiniciar" : "Baixar"}</Button>
              : undefined
          }
        >
          <Typography variant="body2" sx={{ fontWeight: 800 }}>
            {updateState.status === "downloaded"
              ? `Versão ${updateState.availableVersion ?? ""} pronta para instalar`
              : updateState.status === "downloading"
                ? `Baixando nova versão · ${Math.round(updateState.percent ?? 0)}%`
                : `Nova versão ${updateState.availableVersion ?? ""} disponível`}
          </Typography>
        </Alert>
      )}

      <Popover open={Boolean(calendarAnchor)} anchorEl={calendarAnchor} onClose={() => setCalendarAnchor(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { sx: { mt: 1, width: { xs: 340, sm: 420 }, maxWidth: "calc(100vw - 24px)", maxHeight: "calc(100dvh - 90px)", borderRadius: 2 } } }}>
        <Box sx={{ p: 1.5 }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}><IconButton size="small" aria-label="Mês anterior" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft /></IconButton><Typography sx={{ fontWeight: 850, textTransform: "capitalize" }}>{month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</Typography><IconButton size="small" aria-label="Próximo mês" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight /></IconButton></Stack>
          <Paper variant="outlined" sx={{ p: 1, mb: 1, borderRadius: 1.8 }}>
            <Stack direction="row" spacing={.75} sx={{ alignItems: "center" }}>
              <TextField
                size="small"
                fullWidth
                label="Cidade da previsão"
                placeholder="Ex.: Curitiba, PR"
                value={weatherCityInput}
                onChange={(event) => setWeatherCityInput(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") void saveWeatherCity(); }}
                slotProps={{ htmlInput: { maxLength: 120, "aria-label": "Cidade da previsão do tempo" } }}
              />
              {weatherCityInput.trim() !== (calendarWeather?.city ?? "").trim() && <Button size="small" variant="outlined" onClick={() => void saveWeatherCity()} disabled={weatherSaving || weatherLoading} sx={{ whiteSpace: "nowrap", textTransform: "none" }}>
                {weatherSaving ? <CircularProgress size={16} /> : "Salvar"}
              </Button>}
            </Stack>
            {weatherError && <Alert severity="warning" sx={{ mt: .8, py: 0, "& .MuiAlert-message": { py: .6, fontSize: ".72rem" } }}>{weatherError}</Alert>}
            {weatherLoading && <Stack direction="row" spacing={.8} sx={{ alignItems: "center", mt: .9 }}><CircularProgress size={16} /><Typography variant="caption" color="text.secondary">Carregando previsão...</Typography></Stack>}
            {!weatherLoading && calendarWeather && !calendarWeather.configured && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .7 }}>Previsão indisponível neste servidor.</Typography>}
            {!weatherLoading && calendarWeather?.configured && !calendarWeather.city && <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .7 }}>Informe uma cidade para consultar os próximos 3 dias.</Typography>}
            {!weatherLoading && calendarWeather?.days.length ? <>
              <Typography variant="caption" sx={{ display: "block", mt: .8, fontWeight: 800 }}>Previsão para os próximos 3 dias</Typography>
              <Stack direction="row" spacing={.6} sx={{ mt: 1 }}>
                {calendarWeather.days.map((day) => <Box key={day.date} sx={{ flex: 1, minWidth: 0, p: .75, borderRadius: 1.3, bgcolor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,.045)" : "rgba(15,23,42,.035)" }}>
                  <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: .25 }}>
                    <Typography variant="caption" sx={{ fontWeight: 800, textTransform: "capitalize" }}>{new Date(`${day.date}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit" })}</Typography>
                    {day.iconUrl && <Box component="img" src={day.iconUrl} alt="" aria-hidden="true" sx={{ width: 28, height: 28, flexShrink: 0 }} />}
                  </Stack>
                  <Typography variant="caption" sx={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={day.condition}>{day.condition}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 850, mt: .25 }}>{Math.round(day.minC)}° / {Math.round(day.maxC)}°</Typography>
                  {day.chanceOfRain!=null && <Typography variant="caption" color="text.secondary">Chuva {Math.round(day.chanceOfRain)}%</Typography>}
                </Box>)}
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .55 }}>
                {calendarWeather.provider==="INMET"?<a href="https://previsao.inmet.gov.br/" target="_blank" rel="noreferrer" style={{color:"inherit"}}>INMET</a>:<a href="https://www.weatherapi.com/" target="_blank" rel="noreferrer" style={{ color: "inherit" }}>WeatherAPI.com</a>} · A previsão pode variar conforme o local e o horário.
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .45, lineHeight: 1.35 }}>
                Não use como única base para decisões de segurança, aviação, navegação ou emergências; consulte fontes oficiais.
              </Typography>
            </> : null}
          </Paper>
          {events.some(e=>e.risk) && <Box sx={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:.5,my:1.25}}>
            {Object.entries(legend).map(([key,label])=><Stack key={key} direction="row" sx={{gap:.6,alignItems:"center"}}>
              <Box sx={{width:8,height:8,borderRadius:"50%",bgcolor:deliveryColors[key]}}/><Typography variant="caption">{label}</Typography>
            </Stack>)}
          </Box>}
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: .25 }}>{["D","S","T","Q","Q","S","S"].map((label, index) => <Typography key={`${label}-${index}`} variant="caption" sx={{ textAlign: "center", fontWeight: 800, color: "text.secondary" }}>{label}</Typography>)}{days.map((day) => { const key = dateKey(day); const entries = events.filter((item) => eventDay(item) === key); const dots=[...new Set(entries.flatMap(item=>item.risk?[eventColor(item),deliveryColors[item.risk]]:["text.disabled"]))]; const holiday = holidays.some((item) => holidayDateKey(item.date) === key); const weather = weatherByDate.get(key); const inMonth = day.getMonth() === month.getMonth(); return <Box component="button" key={key} onClick={() => setSelectedDate(key)} aria-label={`${day.toLocaleDateString("pt-BR", { dateStyle: "full" })}${weather ? `, ${weather.condition}, ${Math.round(weather.minC)} a ${Math.round(weather.maxC)} graus` : ""}`} title={weather ? `${weather.condition} · ${Math.round(weather.minC)}°/${Math.round(weather.maxC)}°` : undefined} sx={{ appearance: "none", border: "1px solid", borderColor: key === selectedDate ? aliareColors.green : "transparent", borderRadius: 1, minHeight: 42, bgcolor: key === selectedDate ? "rgba(24,199,122,.10)" : "transparent", color: inMonth ? "text.primary" : "text.disabled", cursor: "pointer", position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", p: .1 }}><Typography variant="caption" sx={{ fontWeight: 700, lineHeight: 1 }}>{day.getDate()}</Typography>{weather?.iconUrl && <Box component="img" src={weather.iconUrl} alt="" aria-hidden="true" sx={{ width: 19, height: 19, display: "block", my: -.15 }} />}{!weather?.iconUrl && <Box sx={{ height: 16 }} />}<Stack direction="row" sx={{position:"absolute",bottom:2,gap:"2px"}}>{dots.map(color=><Box key={color} sx={{width:4,height:4,borderRadius:"50%",bgcolor:color}}/>)}</Stack>{holiday && <Box sx={{ position: "absolute", top: 2, right: 2, width: 4, height: 4, borderRadius: "50%", bgcolor: "warning.main" }} />}</Box>; })}</Box>
          <Box sx={{ mt: 1, pt: 1, borderTop: "1px solid", borderColor: "divider" }}>
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800, fontSize: ".88rem" }}>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString("pt-BR", { dateStyle: "full" })}</Typography>
                {selectedHoliday && <Typography variant="caption" sx={{ color: "warning.dark", fontWeight: 750 }}>Feriado: {selectedHoliday.name}</Typography>}
                {selectedWeather && <Stack direction="row" spacing={.35} sx={{ alignItems: "center", mt: .2 }}>
                  {selectedWeather.iconUrl && <Box component="img" src={selectedWeather.iconUrl} alt={selectedWeather.condition} sx={{ width: 28, height: 28 }} />}
                  <Typography variant="caption" color="text.secondary">{selectedWeather.condition} · {Math.round(selectedWeather.minC)}° / {Math.round(selectedWeather.maxC)}°{selectedWeather.chanceOfRain!=null && " · chuva "+Math.round(selectedWeather.chanceOfRain)+"%"}</Typography>
                </Stack>}
              </Box>
              <Button size="small" variant="contained" startIcon={<AddOutlined />} onClick={() => openCreateMeeting(selectedDate)} sx={{ whiteSpace: "nowrap", textTransform: "none" }}>Reunião</Button>
            </Stack>
            <List dense sx={{ maxHeight: 210, overflowY: "auto", mt: .4 }}>
              {selectedEvents.map((item) => item.kind === "meeting" && item.meeting
                ? <ListItemButton key={item.id} onClick={() => openMeeting(item.meeting!)} sx={{ px: .7, py: .65, borderRadius: 1.4, mb: .3, border: "1px solid", borderColor: "rgba(24,199,122,.18)", bgcolor: (theme) => theme.palette.mode === "dark" ? "rgba(24,199,122,.035)" : "rgba(24,199,122,.025)" }}>
                    <Box sx={{ width: 30, height: 30, mr: .8, borderRadius: 1.3, display: "grid", placeItems: "center", bgcolor: "rgba(24,199,122,.10)", color: "primary.main", flexShrink: 0 }}><VideoCallOutlined sx={{ fontSize: 18 }} /></Box>
                    <ListItemText primary={item.title} secondary={item.subtitle} slotProps={{ primary: { sx: { fontSize: ".76rem", fontWeight: 800 } }, secondary: { noWrap: !item.risk, sx: { fontSize: ".74rem" } } }} />
                    <Chip size="small" label="Reunião" color="success" variant="outlined" sx={{ height: 20, fontSize: ".62rem" }} />
                  </ListItemButton>
                : <ListItemButton key={item.id} onClick={() => go(item.path)} sx={{ px: 1, mb:.5, borderRadius: 1, borderLeft:item.risk?4:0,borderColor:eventColor(item),bgcolor:item.risk?"action.hover":undefined }}>
                    <ListItemText primary={item.title} secondary={item.subtitle} slotProps={{ primary: { sx: { fontSize: ".76rem", fontWeight: 700 } }, secondary: { noWrap: !item.risk, sx: { fontSize: ".74rem" } } }} />
                  </ListItemButton>
              )}
              {!selectedEvents.length && <Typography variant="body2" color="text.secondary" sx={{ py: 1.5 }}>Nenhum evento nesta data. Você pode agendar uma reunião.</Typography>}
            </List>
          </Box>
        </Box>
      </Popover>

      <Dialog open={meetingDialogOpen} onClose={() => !meetingSaving && setMeetingDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1 }}>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 900 }}>{editingMeeting ? "Detalhes da reunião" : "Agendar reunião"}</Typography>
              <Typography variant="caption" color="text.secondary">{editingMeeting ? `Organizada por ${editingMeeting.createdBy.name}` : "A reunião ficará visível no calendário dos participantes internos."}</Typography>
            </Box>
            {editingMeeting && <Chip size="small" color="success" variant="outlined" label="Reunião" />}
          </Stack>
        </DialogTitle>
        <DialogContent dividers>
          {meetingError && <Alert severity="error" sx={{ mb: 1.5 }}>{meetingError}</Alert>}
          <Stack spacing={1.35} sx={{ pt: .3 }}>
            <TextField
              autoFocus={!editingMeeting}
              fullWidth
              label="Assunto da reunião"
              value={meetingForm.title}
              disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
              onChange={(event) => setMeetingForm((current) => ({ ...current, title: event.target.value }))}
              slotProps={{ htmlInput: { maxLength: 180 } }}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1 }}>
              <TextField
                label="Início"
                type="datetime-local"
                value={meetingForm.startAt}
                disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
                onChange={(event) => setMeetingForm((current) => ({ ...current, startAt: event.target.value }))}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="Término"
                type="datetime-local"
                value={meetingForm.endAt}
                disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
                onChange={(event) => setMeetingForm((current) => ({ ...current, endAt: event.target.value }))}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Box>
            <TextField
              select
              fullWidth
              label="Lembrete"
              value={meetingForm.reminderMinutes}
              disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
              onChange={(event) => setMeetingForm((current) => ({ ...current, reminderMinutes: Number(event.target.value) }))}
              helperText={`Avisar no Hub ${meetingForm.reminderMinutes} minuto(s) antes e novamente no horário da reunião.`}
            >
              <MenuItem value={5}>5 minutos antes</MenuItem>
              <MenuItem value={10}>10 minutos antes</MenuItem>
              <MenuItem value={15}>15 minutos antes</MenuItem>
              <MenuItem value={30}>30 minutos antes</MenuItem>
            </TextField>
            <Autocomplete
              multiple
              options={meetingParticipants}
              value={meetingParticipants.filter((person) => meetingForm.participantIds.includes(person.id))}
              getOptionLabel={(person) => `${person.name} · @${person.username}`}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
              onChange={(_, values) => setMeetingForm((current) => ({ ...current, participantIds: values.map((person) => person.id) }))}
              renderInput={(params) => <TextField {...params} label="Participantes internos" placeholder="Selecione pessoas do Hub" />}
            />
            <TextField
              fullWidth
              label="Convidados externos"
              placeholder="email@cliente.com, outro@empresa.com"
              helperText="Separe os e-mails por vírgula. O Hub não envia e-mail automaticamente nesta versão; use o convite .ics."
              value={meetingForm.externalAttendees}
              disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
              onChange={(event) => setMeetingForm((current) => ({ ...current, externalAttendees: event.target.value }))}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1 }}>
              <TextField
                fullWidth
                label="Local"
                placeholder="Teams, Sala 1, Meet..."
                value={meetingForm.location}
                disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
                onChange={(event) => setMeetingForm((current) => ({ ...current, location: event.target.value }))}
              />
              <TextField
                fullWidth
                label="Link da reunião"
                placeholder="https://teams.microsoft.com/..."
                value={meetingForm.meetingUrl}
                disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
                onChange={(event) => setMeetingForm((current) => ({ ...current, meetingUrl: event.target.value }))}
              />
            </Box>
            <TextField
              fullWidth
              multiline
              minRows={3}
              label="Pauta / descrição"
              value={meetingForm.description}
              disabled={Boolean(editingMeeting && !editingMeeting.canManage)}
              onChange={(event) => setMeetingForm((current) => ({ ...current, description: event.target.value }))}
              slotProps={{ htmlInput: { maxLength: 4000 } }}
            />
            {editingMeeting && <>
              <Divider />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={.8}>
                {editingMeeting.meetingUrl && <Button variant="outlined" startIcon={<OpenInNewOutlined />} component="a" href={editingMeeting.meetingUrl} target="_blank" rel="noopener noreferrer">Abrir reunião</Button>}
                <Button variant="outlined" startIcon={<DownloadOutlined />} onClick={() => downloadMeetingInvite(editingMeeting)}>Baixar convite .ics</Button>
              </Stack>
            </>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.4, justifyContent: "space-between" }}>
          <Box>
            {editingMeeting?.canManage && <Button color="error" startIcon={<DeleteOutlineOutlined />} disabled={meetingSaving} onClick={() => setCancelMeetingDialogOpen(true)}>Cancelar reunião</Button>}
          </Box>
          <Stack direction="row" spacing={1}>
            <Button disabled={meetingSaving} onClick={() => setMeetingDialogOpen(false)}>Fechar</Button>
            {(!editingMeeting || editingMeeting.canManage) && <Button variant="contained" disabled={meetingSaving || meetingForm.title.trim().length < 3} onClick={() => void saveMeeting()}>{meetingSaving ? "Salvando..." : editingMeeting ? "Salvar alterações" : "Agendar"}</Button>}
          </Stack>
        </DialogActions>
      </Dialog>

      <Dialog open={cancelMeetingDialogOpen} onClose={() => !meetingSaving && setCancelMeetingDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 900 }}>Cancelar reunião?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {editingMeeting ? `A reunião “${editingMeeting.title}” será cancelada no Hub para todos os participantes internos.` : "A reunião será cancelada."}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button disabled={meetingSaving} onClick={() => setCancelMeetingDialogOpen(false)}>Voltar</Button>
          <Button color="error" variant="contained" disabled={meetingSaving} onClick={() => void cancelMeeting()}>
            {meetingSaving ? "Cancelando..." : "Cancelar reunião"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function dateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function holidayDateKey(value: string) {
  const isoDate = value.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
  return isoDate ?? dateKey(new Date(value));
}
function dateTimeLocal(date: Date) { return `${dateKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; }
function defaultMeetingForm(date: string): MeetingForm {
  const now = new Date();
  const isToday = date === dateKey(now);
  const start = isToday ? new Date(now) : new Date(`${date}T09:00:00`);
  if (isToday) {
    start.setSeconds(0,0);
    const minutes = start.getMinutes();
    const rounded = Math.ceil((minutes + 1) / 30) * 30;
    start.setMinutes(rounded);
  }
  const end = new Date(start.getTime() + 30 * 60_000);
  return { title:"", startAt:dateTimeLocal(start), endAt:dateTimeLocal(end), reminderMinutes:15, participantIds:[], externalAttendees:"", location:"", meetingUrl:"", description:"" };
}
function calendarDays(month: Date) { const first = new Date(month.getFullYear(), month.getMonth(), 1); const start = new Date(first); start.setDate(first.getDate() - first.getDay()); return Array.from({ length: 42 }, (_, index) => { const day = new Date(start); day.setDate(start.getDate() + index); return day; }); }

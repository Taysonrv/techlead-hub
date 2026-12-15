import { useEffect, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import { OpenInNewOutlined } from "@mui/icons-material";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { PageHeader } from "./PageHeader";

const bands = {
  critical: { label: "Vence em até 2h", color: "error", action: "Priorize a solução agora. Acione apoio se houver bloqueio." },
  overdue: { label: "Prazo vencido", color: "error", action: "Combine a próxima ação com o responsável e atualize o cliente." },
  warning: { label: "Vence entre 2h e 8h", color: "warning", action: "Reserve tempo para concluir antes do vencimento." },
  handoff: { label: "N1 há mais de 24h", color: "info", action: "Revise o diagnóstico e, se precisar do N2, encaminhe com as evidências e testes realizados." },
} as const;
type Band = keyof typeof bands;
const bandKeys = Object.keys(bands) as Band[];
type Item = {
  movideskId: number; client: string | null; owner: string | null; subject: string; deadline: string | null;
  signals: { band: Band; since: string }[];
};
type Queue = { items: Item[]; scope: "mine" | "team"; checkedAt: string };
const brTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/^#(?=\d)/, "");
}

function deadlineLabel(deadline: string, checkedAt: string) {
  const difference = Date.parse(deadline) - Date.parse(checkedAt);
  const minutes = Math.ceil(Math.abs(difference) / 60_000);
  const duration = minutes >= 60 ? Math.floor(minutes / 60) + "h " + minutes % 60 + "min" : minutes + "min";
  if (difference === 0) return "Vence agora";
  return difference < 0 ? "Vencido há " + duration : "Vence em " + duration;
}

export function SolutionSlaQueue() {
  const [params, setParams] = useSearchParams();
  const selected = bandKeys.find(key => key === params.get("alerta"));
  const [queue, setQueue] = useState<Queue | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy) return;
      busy = true;
      try {
        const result = await api.get<Queue>("/notifications/solution-sla", { signal: controller.signal });
        if (!controller.signal.aborted) { setQueue(result.data); setFailed(false); }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally { busy = false; }
    }
    void refresh();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(onVisible, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [revision]);

  function filter(band?: Band) {
    const next = new URLSearchParams(params);
    if (band) next.set("alerta", band);
    else next.delete("alerta");
    setLimit(25);
    setParams(next, { replace: true });
  }
  const items = queue?.items ?? [];
  const inBand = selected ? items.filter(item => item.signals.some(s => s.band === selected)) : items;
  const query = normalizeSearch(search);
  const visible = query ? inBand.filter(item => normalizeSearch(
    [item.movideskId, item.subject, item.client, item.owner || "Sem responsável"].join(" ")
  ).includes(query)) : inBand;
  return (
    <>
      <PageHeader title="Fila de SLA de solução" eyebrow="Pendências e riscos"
        description={queue?.scope === "mine" ? "Seus atendimentos de produção que exigem ação para proteger a meta de 97%."
          : "Atendimentos de produção que exigem ação para proteger a meta de 97%."}
        meta={queue && `Consulta em ${brTime.format(new Date(queue.checkedAt))} · Horário de Brasília`} />
      {failed && <Alert severity="warning" action={<Button onClick={() => setRevision(n => n + 1)}>Tentar novamente</Button>}>
        {queue ? "Falha ao atualizar. Exibindo a última consulta." : "Não foi possível consultar a fila."}
      </Alert>}
      {!queue && !failed && <CircularProgress aria-label="Carregando atendimentos" size={28} />}
      {queue && <Card variant="outlined"><CardContent>
        <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: "wrap", mb: 2 }} aria-label="Filtrar atendimentos">
          <Chip label={`Todos (${items.length})`} onClick={() => filter()} aria-pressed={!selected} variant={selected ? "outlined" : "filled"} />
          {bandKeys.map(key => <Chip key={key} color={bands[key].color} aria-pressed={selected === key}
            variant={selected === key ? "filled" : "outlined"} onClick={() => filter(key)}
            label={`${bands[key].label} (${items.filter(item => item.signals.some(s => s.band === key)).length})`} />)}
        </Stack>
        <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1, mb: 2, alignItems: { sm: "center" } }}>
          <TextField size="small" label="Buscar por ticket, assunto, cliente ou responsável" type="search"
            value={search} onChange={event => { setSearch(event.target.value); setLimit(25); }} sx={{ flex: 1 }} />
          <Typography variant="body2" color="text.secondary" role="status">{visible.length} de {items.length} atendimentos</Typography>
        </Stack>
        {visible.length === 0 && <Typography>{query ? "Nenhum atendimento corresponde à busca neste recorte." : selected ? "Nenhum atendimento nesta faixa." : "Nenhum atendimento com alerta neste momento."}</Typography>}
        {visible.slice(0, limit).map(item => <Box key={item.movideskId} sx={{ borderTop: 1, borderColor: "divider", py: 1.5 }}>
          <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1, justifyContent: "space-between", alignItems: { sm: "baseline" } }}>
            <Typography sx={{ fontWeight: 700 }}>{item.subject}</Typography>
            <Button href={`https://suporte.aliare.co/Ticket/Edit/${item.movideskId}`} target="_blank" rel="noopener noreferrer"
              size="small" endIcon={<OpenInNewOutlined />} sx={{ flexShrink: 0, alignSelf: "flex-start" }}>Abrir #{item.movideskId}</Button>
          </Stack>
          <Typography variant="body2" color="text.secondary">{[item.client, item.owner || "Sem responsável"].filter(Boolean).join(" · ")}</Typography>
          {item.deadline && <Typography variant="body2">Prazo de solução em {brTime.format(new Date(item.deadline))}</Typography>}
          {queue.scope === "team" && !item.owner && <Typography variant="body2" color="warning.main">Atribua um responsável para acompanhar este atendimento.</Typography>}
          {item.signals.map(({ band, since }) => <Stack key={band} direction={{ xs: "column", sm: "row" }}
            sx={{ alignItems: { xs: "flex-start", sm: "center" }, gap: 1, mt: 1 }}>
            <Chip size="small" color={bands[band].color} label={band === "handoff" ? `N1 há ${24 + Math.floor((Date.parse(queue.checkedAt) - Date.parse(since)) / 3_600_000)}h` : item.deadline ? deadlineLabel(item.deadline, queue.checkedAt) : bands[band].label} /><Typography variant="body2">{bands[band].action}</Typography>
          </Stack>)}
        </Box>)}
        {visible.length > limit && <Button onClick={() => setLimit(n => n + 25)}>Mostrar mais atendimentos</Button>}
      </CardContent></Card>}
    </>
  );
}

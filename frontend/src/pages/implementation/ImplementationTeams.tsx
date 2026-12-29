import { useEffect, useState } from "react";
import { Alert, Autocomplete, Box, Button, Chip, FormControlLabel, LinearProgress, Paper, Stack, Switch, TextField, Typography } from "@mui/material";
import { ForumOutlined, SaveOutlined } from "@mui/icons-material";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { api, getApiErrorMessage } from "../../services/api";

type Route = { client: string; enabled: boolean; configured: boolean };
type Draft = Omit<Route, "configured"> & { webhook: string };
type Settings = { revision: string; clients: string[]; routes: Route[] };
const endpoint = "/implementation/settings/teams";

export function ImplementationTeams() {
  const [data, setData] = useState<Settings>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);

  function load(settings: Settings) {
    setData(settings);
    setDrafts(settings.routes.map(({ client, enabled }) => ({ client, enabled, webhook: "" })));
    setError("");
  }
  useEffect(() => {
    const controller = new AbortController();
    api.get<Settings>(endpoint, { signal: controller.signal })
      .then(r => { if (!controller.signal.aborted) load(r.data); })
      .catch(e => { if (!controller.signal.aborted) setError(getApiErrorMessage(e, "Falha ao consultar os fluxos.")); });
    return () => controller.abort();
  }, [revision]);

  function change(index: number, patch: Partial<Draft>) {
    setSaved(false);
    setError("");
    setDrafts(prev => prev.map((d, i) => i === index ? { ...d, ...patch } : d));
  }
  async function save() {
    setBusy(true);
    try {
      const response = await api.put<Settings>(endpoint, { revision: data?.revision, routes: drafts });
      load(response.data);
      setSaved(true);
    } catch (e) {
      setError(getApiErrorMessage(e, "Não foi possível salvar os fluxos."));
    } finally {
      setBusy(false);
    }
  }
  const count = data?.routes.filter(r => r.enabled).length ?? 0;
  const dirty = drafts.some((d, i) => d.webhook || d.client !== data?.routes[i].client || d.enabled !== data?.routes[i].enabled);
  return <ExecutiveSection compact title="Fluxos do Teams por cliente" icon={<ForumOutlined />}
    subtitle="Use um fluxo por grupo. O Hub envia um card na abertura e outro na conclusão, assim que a versão entregue estiver disponível."
    action={<Chip size="small" color={count ? "success" : "default"} label={count + " de 3 ativos"} />}>
    <Stack spacing={2} aria-busy={busy}>
      {!data && !error && <LinearProgress aria-label="Carregando fluxos do Teams" />}
      {data && <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))" }}>
        {drafts.map((d, i) => {
          const current = data.routes[i];
          const stored = current.configured && current.client === d.client;
          const unavailable = Boolean(d.client && !data.clients.includes(d.client));
          const ready = d.client && !unavailable && (stored || d.webhook.trim());
          return <Paper variant="outlined" key={i} sx={{ p: 2, minWidth: 0, bgcolor: "background.default" }}>
            <Stack spacing={2}>
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 750 }}>Grupo {i + 1}</Typography>
                <FormControlLabel sx={{ mr: 0 }} label={d.enabled ? "Ativo" : "Inativo"}
                  control={<Switch size="small" checked={d.enabled} disabled={busy || !ready}
                    onChange={(_, enabled) => change(i, { enabled })} />} />
              </Stack>
              <Autocomplete size="small" disabled={busy} value={d.client || null}
                options={unavailable ? [d.client, ...data.clients] : data.clients}
                getOptionDisabled={client => drafts.some((other, j) => j !== i && other.client === client)}
                onChange={(_, client) => change(i, { client: client ?? "", enabled: false, webhook: "" })}
                renderInput={props => <TextField {...props} label="Cliente em implantação" error={unavailable}
                  helperText={unavailable ? "Fora da implantação. Remova ou troque o vínculo." : undefined} />} />
              <TextField size="small" type="password" autoComplete="new-password" disabled={busy || !d.client || unavailable}
                label={stored ? "Substituir webhook" : "URL do fluxo do Teams"} value={d.webhook}
                onChange={e => change(i, { webhook: e.target.value })}
                helperText={stored ? "Deixe em branco para manter a URL salva." : "Cole a URL do fluxo criado no grupo deste cliente."} />
              {d.client && <Button size="small" color="error" sx={{ alignSelf: "flex-start" }} disabled={busy}
                onClick={() => change(i, { client: "", enabled: false, webhook: "" })}>Remover vínculo</Button>}
            </Stack>
          </Paper>;
        })}
      </Box>}
      {error && <Alert severity="error" action={<Button color="inherit" onClick={() => refresh(n => n + 1)}>Recarregar fluxos</Button>}>{error}</Alert>}
      {saved && <Alert severity="success">Fluxos do Teams salvos.</Alert>}
      {data && <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
        <Typography variant="body2" color="text.secondary">Confira o grupo de destino no Teams antes de ativar. Só serão enviados eventos a partir da ativação.</Typography>
        <Button variant="contained" sx={{ flexShrink: 0 }} disabled={busy || !dirty} startIcon={<SaveOutlined />} onClick={save}>
          {busy ? "Salvando…" : "Salvar fluxos do Teams"}
        </Button>
      </Stack>}
    </Stack>
  </ExecutiveSection>;
}

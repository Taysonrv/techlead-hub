import { useState } from "react";
import { Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { api, getApiErrorMessage } from "../../services/api";
import { emptyAllocation, modes, parseSchedule, products, withForecasts, type Allocation } from "./goLive";
import { formatDate, short, type Config } from "./portfolio";

const details = [["consultores", "Consultoria"], ["apoio", "Apoio"], ["importacao", "Importação de dados"]] as const;
const grid = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3,minmax(0,1fr))" }, gap: 1.5 };

export function GoLiveDialog({ config, canEdit, close, saved }: {
  config: Config; canEdit: boolean; close: () => void; saved: () => void;
}) {
  const [rows, setRows] = useState(config.schedule ?? []);
  const [editing, setEditing] = useState<number | null>(null);
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(config.schedule ?? []);
  const proposed = withForecasts(config, rows);
  const count = proposed.filter((p, i) => p !== config.projects[i]).length;
  const leave = () => {
    if (!busy && (!dirty || window.confirm("Descartar as alterações da escala?"))) close();
  };
  function change(index: number, patch: Partial<Allocation>) {
    setRows(rows.map((a, i) => index === i ? { ...a, ...patch } : a));
  }
  async function read(file: File) {
    setBusy(true);
    setError("");
    try {
      if (file.size > 500_000) throw new Error("O arquivo ultrapassa 500 KB.");
      const next = parseSchedule(await file.text(), { ...config, schedule: rows });
      setRows(next);
      setEditing(null);
      setPreview(true);
    } catch (e) {
      setError(e instanceof SyntaxError ? "O arquivo não contém um JSON válido." : (e as Error).message);
    } finally { setBusy(false); }
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await api.put("/implementation", { ...config, projects: copy ? proposed : config.projects, schedule: rows });
      saved();
    } catch (e) {
      setError(getApiErrorMessage(e, "Não foi possível salvar a escala."));
      setBusy(false);
    }
  }
  function download() {
    const file = new Blob([JSON.stringify({ formato: "hub-go-live-v1", alocacoes: rows }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "escala-go-live.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return <Dialog open fullWidth maxWidth="md" onClose={leave} aria-labelledby="go-live-title">
    <DialogTitle id="go-live-title">Escala de go-live</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={1.5}>
        <Typography variant="body2" color="text.secondary">
          {new Set(rows.map(r => r.projeto.trim().toUpperCase())).size} projetos · {rows.length} alocações disponíveis · Todas as datas da escala são previstas.
        </Typography>
        {canEdit && <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button component="label" variant="outlined" disabled={busy}>Importar escala
            <input hidden type="file" accept=".json,application/json" onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void read(file);
            }} />
          </Button>
          <Button disabled={busy || rows.length >= 100} onClick={() => { setEditing(rows.length); setRows([...rows, { ...emptyAllocation }]); }}>Nova alocação</Button>
          <Button disabled={busy || !rows.length || dirty} onClick={download}>Exportar escala</Button>
        </Box>}
        {preview && <Alert severity="info">Prévia da importação. Linhas de mesmo projeto e produto serão atualizadas ao salvar. Os nomes não concedem acesso nem confirmam entrada em produção.</Alert>}
        {!rows.length && <Alert severity="info">{canEdit ? "Importe a escala em JSON ou registre uma alocação." : "Nenhuma escala vinculada aos seus projetos."}</Alert>}
        {rows.map((a, i) => {
          const p = config.projects.find(item => item.client === a.vinculo);
          const edit = canEdit && editing === i;
          return <Paper key={i} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Stack spacing={1.5}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 850, overflowWrap: "anywhere" }}>{a.projeto || "Nova alocação"}</Typography>
                <Chip label={a.produto} size="small" color={a.produto === "SIMER" ? "primary" : "default"} variant="outlined" />
                <Typography variant="body2">{a.modalidade}</Typography>
                {canEdit && <Button size="small" sx={{ ml: "auto" }} disabled={busy} onClick={() => setEditing(edit ? null : i)}>{edit ? "Recolher" : "Editar"}</Button>}
              </Box>
              {!edit ? <>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Go-live · {a.previsao || "A confirmar"}{a.previsao.length === 5 && " (ano a confirmar)"}
                  {a.chegada && "　·　Chegada ao cliente em " + a.chegada}
                </Typography>
                <Box sx={grid}>
                  {details.map(([field, label]) => <Box key={field}>
                    <Typography variant="caption" color="text.secondary">{label}</Typography>
                    <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{a[field] || "Não informado"}</Typography>
                  </Box>)}
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {p ? "Carteira SIMER · " + short(p.client) : "Somente planejamento"}
                  {p?.forecast && formatDate(p.forecast) !== a.previsao && " · Previsão já cadastrada no projeto em " + formatDate(p.forecast)}
                </Typography>
              </> : <>
                <Box sx={grid}>
                  <TextField size="small" label="Projeto" required value={a.projeto} onChange={e => change(i, { projeto: e.target.value })} />
                  <TextField size="small" label="Produto" select value={a.produto} onChange={e => change(i, { produto: e.target.value, vinculo: "" })}>
                    {products.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                  </TextField>
                  <TextField size="small" label="Modalidade" select value={a.modalidade} onChange={e => change(i, { modalidade: e.target.value })}>
                    {modes.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                  </TextField>
                  {(["previsao", "chegada"] as const).map(f => <TextField size="small" key={f} label={f === "previsao" ? "Go-live previsto" : "Chegada ao cliente"}
                    helperText="DD/MM ou DD/MM/AAAA" value={a[f]} onChange={e => change(i, { [f]: e.target.value })} />)}
                  <TextField size="small" label="Vínculo com a carteira" select disabled={a.produto !== "SIMER"} value={a.vinculo || "*"}
                    onChange={e => change(i, { vinculo: e.target.value === "*" ? "" : e.target.value })}>
                    <MenuItem value="*">Somente planejamento</MenuItem>
                    {config.projects.map(item => <MenuItem key={item.client} value={item.client}>{item.client}</MenuItem>)}
                  </TextField>
                  {details.map(([field, label]) => <TextField key={field} size="small" label={label} value={a[field]} onChange={e => change(i, { [field]: e.target.value })} />)}
                </Box>
                <Button color="error" disabled={busy} sx={{ alignSelf: "start" }} onClick={() => {
                  setRows(rows.filter((_, n) => i !== n)); setEditing(null);
                }}>Remover da escala</Button>
              </>}
            </Stack>
          </Paper>;
        })}
      </Stack>
    </DialogContent>
    {error && <Alert severity="error">{error}</Alert>}
    <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
      {canEdit && count > 0 && <FormControlLabel sx={{ mr: "auto", ml: 0 }} control={<Checkbox checked={copy} onChange={(_, enabled) => setCopy(enabled)} />}
        label={`Preencher previsões vazias na carteira (${count})`} />}
      <Button disabled={busy} onClick={leave}>{dirty ? "Cancelar" : "Fechar"}</Button>
      {canEdit && <Button variant="contained" disabled={busy || (!dirty && !(copy && count))} onClick={() => void save()}>Salvar escala</Button>}
    </DialogActions>
  </Dialog>;
}

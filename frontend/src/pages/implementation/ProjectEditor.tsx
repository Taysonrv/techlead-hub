import { useState } from "react";
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { api, getApiErrorMessage } from "../../services/api";
import type { Config, Member, Project } from "./portfolio";

const stages = ["Não informada", "Planejamento", "Parametrização", "Treinamento", "Homologação", "Virada", "Acompanhamento"];
const blank: Project = { client: "", lead: null, consultants: [], start: "", forecast: "", live: "", stage: stages[0], progress: null, blocker: "", notes: "" };

export function ProjectEditor({ selected, config, users, admin, close, saved }: {
  selected: Project | "new" | "teams"; config: Config; users: Member[]; admin: boolean; close: () => void; saved: () => void;
}) {
  const [project, setProject] = useState(typeof selected === "string" ? blank : selected);
  const [teams, setTeams] = useState(config.teams.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editingTeams = selected === "teams";
  const add = selected === "new";
  const update = (changes: Partial<Project>) => setProject({ ...project, ...changes });
  async function save() {
    if (!editingTeams && project.live !== (typeof selected === "string" ? "" : selected.live)
      && !window.confirm("Alterar a entrada efetiva reclassifica tickets e tasks entre Implantação e Produção pela data de criação. Confirmar?")) return;
    const projects = add ? [...config.projects, project] : config.projects.map(p => p === selected ? project : p);
    setBusy(true);
    try {
      await api.put("/implementation", { revision: config.revision, projects, teams: teams.split("\n").filter(t => t.trim()) });
      saved();
    } catch (e) {
      setError(getApiErrorMessage(e, "Não foi possível salvar a alteração."));
      setBusy(false);
    }
  }
  return <Dialog open fullWidth maxWidth="sm" onClose={busy ? undefined : close}>
    <DialogTitle>{editingTeams ? "Equipes de Implantação" : add ? "Novo projeto SIMER" : project.client}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2} sx={{ pt: 1 }}>
        {editingTeams ? <TextField label="Nomes das equipes no Movidesk" multiline minRows={5} value={teams}
          helperText="Um nome exato por linha. A equipe atual e o histórico de responsáveis serão considerados."
          onChange={e => setTeams(e.target.value)} /> : <>
          {add && <TextField required label="Organização no Movidesk" helperText="Use o nome exato. O cadastro amplia a sincronização do SIMER. Para trazer registros antigos, faça uma sincronização completa."
            value={project.client} onChange={e => update({ client: e.target.value })} />}
          {admin && <>
            <TextField select label="Líder do projeto" value={project.lead ?? ""} onChange={e => update({ lead: Number(e.target.value) || null })}>
              <MenuItem value="">Sem vínculo</MenuItem>
              {users.map(u => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
            </TextField>
            <Autocomplete multiple options={users} getOptionKey={u => u.id} getOptionLabel={u => u.name}
              value={users.filter(u => project.consultants.includes(u.id))}
              onChange={(_, items) => update({ consultants: items.map(u => u.id) })}
              renderInput={params => <TextField {...params} label="Consultores" helperText="O acesso depende do perfil definido em Permissões por usuário. Confira o vínculo do Movidesk em Usuários." />} />
          </>}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <TextField fullWidth select label="Etapa" value={project.stage} onChange={e => update({ stage: e.target.value })}>
              {stages.map(stage => <MenuItem key={stage} value={stage}>{stage}</MenuItem>)}
            </TextField>
            <TextField fullWidth label="Progresso (%)" type="number" value={project.progress ?? ""} slotProps={{ htmlInput: { min: 0, max: 100 } }}
              onChange={e => update({ progress: e.target.value === "" ? null : Number(e.target.value) })} />
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            {(["start", "forecast", "live"] as const).map((key, i) => <TextField key={key} type="date" fullWidth
              label={["Início", "Previsão", "Entrada efetiva"][i]} slotProps={{ inputLabel: { shrink: true } }}
              disabled={(key !== "forecast" && !admin) || (key === "live" && project.client === "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR")}
              value={project[key]} onChange={e => update({ [key]: e.target.value })} />)}
          </Stack>
          <TextField label="Impedimento atual" multiline minRows={2} value={project.blocker} onChange={e => update({ blocker: e.target.value })}
            helperText="Enquanto preenchido, sinaliza risco no projeto em implantação." slotProps={{ htmlInput: { maxLength: 500 } }} />
          <TextField label="Observações e próximos passos" multiline minRows={3} value={project.notes}
            onChange={e => update({ notes: e.target.value })} slotProps={{ htmlInput: { maxLength: 1500 } }} />
        </>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={close}>Cancelar</Button>
      <Button variant="contained" disabled={busy || (add && !project.client.trim())} onClick={() => void save()}>Salvar</Button>
    </DialogActions>
  </Dialog>;
}

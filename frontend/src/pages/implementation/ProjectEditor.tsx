import { useState } from "react";
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { api, getApiErrorMessage } from "../../services/api";
import { type Config, type Member, type Project } from "./portfolio";

const stages = ["Não informada", "Planejamento", "Parametrização", "Treinamento", "Homologação", "Virada", "Acompanhamento"];
const blank: Project = { client: "", lead: null, consultants: [], start: "", forecast: "", live: "", stage: stages[0], progress: null, blocker: "", notes: "" };

export function ProjectEditor({ selected, config, users, admin, close, saved }: {
  selected: Project | "new"; config: Config; users: Member[]; admin: boolean; close: () => void; saved: () => void;
}) {
  const [project, setProject] = useState(typeof selected === "string" ? blank : selected);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingName,setPendingName] = useState("");
  const add = selected === "new";
  const update = (changes: Partial<Project>) => setProject({ ...project, ...changes });
  async function save() {
    if (project.live !== (typeof selected === "string" ? "" : selected.live)
      && !window.confirm("Alterar a entrada efetiva reclassifica tickets e tasks entre Implantação e Produção pela data de criação. Confirmar?")) return;
    const names = Array.from(new Set([...(project.consultantNames??[]),pendingName.trim()].filter(Boolean)));
    const draft={...project,consultantNames:names};
    const projects = add ? [...config.projects, draft] : config.projects.map(p => typeof selected!=="string" && p.client===selected.client ? draft : p);
    setBusy(true);
    try {
      await api.put("/implementation", { revision: config.revision, projects, teams: config.teams });
      saved();
    } catch (e) {
      setError(getApiErrorMessage(e, "Não foi possível salvar a alteração."));
      setBusy(false);
    }
  }
  return <Dialog open fullWidth maxWidth={false} slotProps={{paper:{sx:{width:640,m:{xs:1,sm:3},maxWidth:"calc(100vw - 24px)",maxHeight:"min(86dvh,850px)"}}}} onClose={busy ? undefined : close}>
    <DialogTitle>{add ? "Novo projeto SIMER" : project.client}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2} sx={{ pt: 1 }}>
          {add && <TextField required label="Organização no Movidesk" helperText="Use o nome exato. A próxima sincronização do Movidesk buscará também o histórico deste cliente desde 2026."
            value={project.client} onChange={e => update({ client: e.target.value })} />}
          {admin && <>
            {project.pending !== undefined && !project.live && <TextField select label="Participação na carteira" value={project.pending ? "pending" : "active"}
              onChange={e => update({ pending: e.target.value === "pending" })}>
              <MenuItem value="pending">A confirmar · consulta individual</MenuItem>
              <MenuItem value="active">Incluir na carteira ativa</MenuItem>
            </TextField>}
            <TextField select label="Líder do projeto" value={project.lead ?? ""} onChange={e => update({ lead: Number(e.target.value) || null })}>
              <MenuItem value="">Sem vínculo</MenuItem>
              {users.map(u => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
            </TextField>
          </>}
          <Autocomplete multiple options={users.filter(u=>admin || u.assignable || project.consultants.includes(u.id))} getOptionKey={u => u.id} getOptionLabel={u => u.name}
              value={users.filter(u => project.consultants.includes(u.id))}
              onChange={(_, items) => update({ consultants: [...items.map(u => u.id),...project.consultants.filter(id=>!users.some(u=>u.id===id))] })}
              renderInput={params => <TextField {...params} label="Consultores com conta no Hub" helperText="O vínculo libera este projeto para usuários com perfil de consultor." />} />
          <Autocomplete multiple freeSolo options={users.map(u=>u.movideskOwnerName||u.name).filter((name,i,all)=>all.indexOf(name)===i)}
            value={project.consultantNames??[]} inputValue={pendingName}
            onInputChange={(_,v,reason)=>{if(reason!=="reset" && reason!=="blur")setPendingName(v);}}
            onChange={(_,v)=>{update({consultantNames:v});setPendingName("");}}
            renderInput={params=><TextField {...params} label="Consultores pelo nome no Movidesk"
              helperText="Digite o nome completo e pressione Enter. Esses nomes identificam autores e participantes sem conceder acesso."/>}/>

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
              disabled={(key === "live" && !admin) || (key === "live" && project.client === "COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR")}
              value={project[key]} onChange={e => update({ [key]: e.target.value })} />)}
          </Stack>
          <TextField label="Impedimento atual" multiline minRows={2} value={project.blocker} onChange={e => update({ blocker: e.target.value })}
            helperText="Enquanto preenchido, sinaliza risco no projeto em implantação." slotProps={{ htmlInput: { maxLength: 500 } }} />
          <TextField label="Observações e próximos passos" multiline minRows={3} value={project.notes}
            onChange={e => update({ notes: e.target.value })} slotProps={{ htmlInput: { maxLength: 1500 } }} />
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={close}>Cancelar</Button>
      <Button variant="contained" disabled={busy || (add && !project.client.trim())} onClick={() => void save()}>Salvar</Button>
    </DialogActions>
  </Dialog>;
}

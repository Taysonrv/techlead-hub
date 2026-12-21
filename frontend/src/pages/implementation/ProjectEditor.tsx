import { useState } from "react";
import { Alert, Autocomplete, Box, Button, Checkbox, FormControlLabel, Typography, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from "@mui/material";
import { api, getApiErrorMessage } from "../../services/api";
import { readRoster, type Config, type Recipient, type Member, type Project } from "./portfolio";

const stages = ["Não informada", "Planejamento", "Parametrização", "Treinamento", "Homologação", "Virada", "Acompanhamento"];
const blank: Project = { client: "", lead: null, consultants: [], start: "", forecast: "", live: "", stage: stages[0], progress: null, blocker: "", notes: "" };

export function ProjectEditor({ selected, config, users, recipients, admin, close, saved }: {
  selected: Project | "new" | "teams"; config: Config; users: Member[]; recipients: Recipient[]; admin: boolean; close: () => void; saved: () => void;
}) {
  const [project, setProject] = useState(typeof selected === "string" ? blank : selected);
  const [recipientId, setRecipientId] = useState(config.recipientId ?? 0);
  const [confirmed,setConfirmed] = useState(false);
  const [search,setSearch] = useState("");
  const target = recipients.find(r=>r.id===recipientId);
  const needsGrant = selected==="teams" && !!target && !target.lead;
  const invalid = selected==="teams" && !!recipientId && (!target || (needsGrant && !confirmed));
  const [roster, setRoster] = useState(config.roster);
  const [teams, setTeams] = useState(config.teams.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editingTeams = selected === "teams";
  const [pendingName,setPendingName] = useState("");
  const add = selected === "new";
  const update = (changes: Partial<Project>) => setProject({ ...project, ...changes });
  async function save() {
    if(invalid)return;
    if (!editingTeams && project.live !== (typeof selected === "string" ? "" : selected.live)
      && !window.confirm("Alterar a entrada efetiva reclassifica tickets e tasks entre Implantação e Produção pela data de criação. Confirmar?")) return;
    const names = Array.from(new Set([...(project.consultantNames??[]),pendingName.trim()].filter(Boolean)));
    const draft={...project,consultantNames:names};
    const projects = add ? [...config.projects, draft] : config.projects.map(p => typeof selected!=="string" && p.client===selected.client ? draft : p);
    setBusy(true);
    try {
      await api.put("/implementation", { revision: config.revision, projects, ...(needsGrant && confirmed ? {enableLead:{id:target!.id,version:target!.version}}:{}), ...(editingTeams ? { recipientId: recipientId || null } : {}), ...(editingTeams && roster ? { roster } : {}), teams: teams.split("\n").filter(t => t.trim()) });
      saved();
    } catch (e) {
      setError(getApiErrorMessage(e, "Não foi possível salvar a alteração."));
      setBusy(false);
    }
  }
  return <Dialog open fullWidth maxWidth={false} slotProps={{paper:{sx:{width:editingTeams?880:640,m:{xs:1,sm:3},maxWidth:"calc(100vw - 24px)",maxHeight:"min(86dvh,850px)"}}}} onClose={busy ? undefined : close}>
    <DialogTitle>{editingTeams ? "Equipes de Implantação" : add ? "Novo projeto SIMER" : project.client}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2} sx={{ pt: 1 }}>
        {editingTeams ? <>
          <Typography variant="subtitle2">Alertas de atendimentos, tarefas e versões</Typography>
          <Autocomplete size="small" options={recipients} value={target??null}
            getOptionKey={u=>u.id} getOptionLabel={u=>[u.name,u.email].filter(Boolean).join(" · ")}
            isOptionEqualToValue={(a,b)=>a.id===b.id}
            onChange={(_,u)=>{setRecipientId(u?.id??0);setConfirmed(false);}}
            renderOption={(props,u)=>{const {key,...other}=props;return <li key={key} {...other}>
              <Stack sx={{minWidth:0,overflowWrap:"anywhere"}}><Typography variant="body2" sx={{fontWeight:700}}>{u.name}</Typography>
              <Typography variant="caption">{u.email} · {u.lead?"Liderança de Implantação":"Requer troca de perfil"}</Typography></Stack>
            </li>;}}
            renderInput={params=><TextField {...params} label="Destinatário exclusivo dos alertas"
              placeholder="Pesquise por nome ou e-mail" helperText="Contas ativas e aprovadas, exceto administradores. Limpe a seleção e salve para desativar."/>}/>
          {!!recipientId && !target && <Alert severity="warning" action={<Button onClick={()=>setRecipientId(0)}>Desativar</Button>}>Conta indisponível. Escolha outro destinatário.</Alert>}
          {!recipients.length && <Alert severity="info">Cadastre ou aprove a conta em Configurações → Equipe e atualize a Central.</Alert>}
          {needsGrant && <Alert severity="warning">
            A área atual de {target?.name} será substituída pela liderança de toda a carteira de Implantação SIMER.
            O acesso às rotinas gerais será removido. Acesso a produção e conhecimento será mantido se já autorizado.
            <FormControlLabel sx={{display:"flex"}} control={<Checkbox checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>}
              label="Confirmo a troca de perfil e o recebimento exclusivo de alertas"/>
          </Alert>}
          <Box sx={{display:"flex",gap:1,alignItems:"center",flexWrap:"wrap",borderTop:1,borderColor:"divider",pt:2}}>
          <Typography variant="subtitle2" sx={{mr:"auto"}}>Consultores · {roster?.length??0}</Typography>
          <TextField size="small" label="Buscar consultor" value={search} onChange={e=>setSearch(e.target.value)}/>
          <Button size="small" component="label" variant="outlined">Importar JSON
            <input hidden type="file" accept=".json" onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 200000) throw new Error("Arquivo de equipe muito grande.");
                const next = readRoster(await file.text(), config.projects);
                if (!roster?.length || window.confirm("Substituir a lista de indicadores ao salvar? Os acessos serão preservados.")) setRoster(next);
                setError("");
              } catch (ex) { setError(ex instanceof Error ? ex.message : "Confira o arquivo da equipe."); }
            }} />
          </Button></Box>
          <Typography variant="caption" color="text.secondary">O nome no Movidesk identifica a participação nos indicadores. Defina o acesso em Projetos.</Typography>
          {!!roster?.length && <>
            <Box sx={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,310px),1fr))",gap:2,rowGap:2.25}}>
            {roster.map((r,i)=>[r.email,r.owner,r.name,r.client].join(" ").toLowerCase().includes(search.trim().toLowerCase()) &&
              <TextField key={r.email||r.name} size="small" label={r.name} placeholder="Nome no Movidesk" slotProps={{inputLabel:{shrink:true}}}
                value={r.owner} onChange={e=>setRoster(roster.map((item,j)=>i===j?{...item,owner:e.target.value}:item))}
                helperText={[r.email,r.client||"Carteira",r.goLive&&"Virada"].filter(Boolean).join(" · ")} />)}
            </Box>
          </>}
          <TextField label="Nomes das equipes no Movidesk" multiline minRows={2} maxRows={5} value={teams}
          helperText="Um nome exato por linha. A equipe atual e o histórico de responsáveis serão considerados."
          onChange={e => setTeams(e.target.value)} /></> : <>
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
        </>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={close}>Cancelar</Button>
      <Button variant="contained" disabled={busy || invalid || (add && !project.client.trim())} onClick={() => void save()}>Salvar</Button>
    </DialogActions>
  </Dialog>;
}

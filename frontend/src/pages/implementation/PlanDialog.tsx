import { useState } from "react";
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { api, getApiErrorMessage } from "../../services/api";
import { formatDate, short, type Data, type Task } from "./portfolio";
import { latest, type Entry, type Rules } from "./monitoring";

export type Edit = { kind: "action" | "delivery" | "rules"; entry?: Entry; client?: string; task?: Task };
const limits: Record<keyof Rules,string> = {
  idleHours: "Sem movimentação (horas)", slaHours: "Avisar antes do prazo (horas)", criticalDays: "Virada crítica (dias)",
  warningDays: "Atenção à virada (dias)", staleMinutes: "Sincronização antiga (minutos)",
};

export function PlanDialog({ edit, data, close, refresh, canEdit }: {
  edit: Edit; data: Data; close: () => void; refresh: () => void; canEdit: boolean;
}) {
  const plan = data.monitoring!.plan!;
  const { entry, kind } = edit;
  const delivery = kind === "delivery";
  const last = entry && latest(entry);
  const options = delivery ? ["Em homologação","Homologada","Validada pelo cliente","Reprovada"] :
    ["Pendente","Em andamento","Bloqueada","Concluída","Cancelada"];
  const projects = data.config.projects.filter(p => !p.pending);
  const [client,setClient] = useState(entry?.client ?? edit.task?.client ?? edit.client ?? "");
  const [title,setTitle] = useState(last?.title ?? "");
  const [owner,setOwner] = useState(last?.owner ?? edit.task?.owner ?? "");
  const [due,setDue] = useState(last?.due ?? data.today);
  const [status,setStatus] = useState(last?.status ?? options[0]);
  const [ticket,setTicket] = useState<number|null>(entry ? entry.ticket : edit.task?.viaTicket ?? null);
  const [task,setTask] = useState<number|null>(entry?.task ?? edit.task?.id ?? null);
  const [rules,setRules] = useState(plan.rules);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const version = entry?.version || edit.task?.version || "";
  const tickets = data.tickets.filter(t => t.client === client && t.phase === "implementation");
  const links = tickets.filter(t => !ticket || ticket === t.id).flatMap(t => t.taskLinks.map(l=>l.id));
  const tasks = [...new Set([...links,...data.tasks.filter(t => t.client === client && t.phase === "implementation" && (!ticket || t.linked.includes(ticket))).map(t=>t.id)])];
  const disabled = busy || !canEdit;
  async function save() {
    setError("");setBusy(true);
    try {
      await api.put("/implementation/monitoring",{kind,id:entry?.id,revision:plan.revision,portfolioRevision:data.config.revision,
        client,ticket,task,version,owner,title,status,due,rules});
      close();refresh();
    } catch (e) { setError(getApiErrorMessage(e,"Não foi possível salvar. Confira os dados."));setBusy(false); }
  }
  return <Dialog open fullWidth maxWidth="sm" onClose={busy ? undefined : close}>
    <DialogTitle>{kind === "rules" ? "Critérios de acompanhamento" : delivery ? "Validação da entrega" : entry ? "Acompanhar ação" : "Nova ação"}</DialogTitle>
    <DialogContent dividers><Stack spacing={2} sx={{ pt: 1 }}>
      {kind === "rules" ? <>
        <Typography variant="body2">Os limites valem para toda a carteira. Os avisos de virada também ocorrem a 15, 7, 3 e 1 dia e no dia previsto.</Typography>
        {(Object.keys(limits) as (keyof Rules)[]).map(k=><TextField key={k} label={limits[k]} type="number" value={rules[k]}
          slotProps={{htmlInput:{min:1,max:k.endsWith("Days") ? 90 : k==="staleMinutes" ? 1440 : 720}}}
          onChange={e=>setRules({...rules,[k]:Number(e.target.value)})} disabled={disabled} />)}
      </> : <>
        {entry || delivery ? <Typography variant="subtitle1" sx={{fontWeight:800}}>
          {[short(client), ticket && "Ticket #"+ticket, task && "Tarefa #"+task,version].filter(Boolean).join(" · ")}
        </Typography> : <>
          <TextField select size="small" label="Projeto" value={client} onChange={e=>{setClient(e.target.value);setTicket(null);setTask(null);}}>
            {projects.map(p=><MenuItem key={p.client} value={p.client}>{short(p.client)}</MenuItem>)}
          </TextField>
          <Autocomplete size="small" options={tickets} disabled={!client} value={tickets.find(t=>t.id===ticket) ?? null}
            getOptionLabel={t=>"#"+t.id+" · "+t.subject} onChange={(_,t)=>{setTicket(t?.id ?? null);setTask(null);}}
            renderInput={params=><TextField {...params} label="Atendimento vinculado (opcional)" />} />
          <Autocomplete size="small" options={tasks} disabled={!client} value={task} getOptionLabel={id=>"#"+id} onChange={(_,id)=>setTask(id)}
            renderInput={params=><TextField {...params} label="Tarefa vinculada (opcional)" />} />
        </>}
        <TextField required multiline minRows={2} disabled={disabled} label={delivery ? "Evidência ou retorno da validação" : "Ação e próximo passo"} value={title}
          onChange={e=>setTitle(e.target.value)} slotProps={{htmlInput:{maxLength:500}}}/>
        <TextField required disabled={disabled} label="Responsável" value={owner} onChange={e=>setOwner(e.target.value)} slotProps={{htmlInput:{maxLength:120}}} />
        <Stack direction={{xs:"column",sm:"row"}} spacing={1}>
          <TextField fullWidth required disabled={disabled} type="date" slotProps={{inputLabel:{shrink:true}}} label="Prazo" value={due} onChange={e=>setDue(e.target.value)} />
          <TextField fullWidth select disabled={disabled} label="Situação" value={status} onChange={e=>setStatus(e.target.value)}>
            {options.map(option=><MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
        </Stack>
        {entry && <Typography variant="subtitle2">Histórico de alterações</Typography>}
        {entry?.changes.slice().reverse().map((c,i)=><Stack key={i} sx={{borderLeft:2,borderColor:"divider",pl:1.5,overflowWrap:"anywhere"}}>
          <Typography variant="caption">{new Date(c.at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · {data.users.find(u=>u.id===c.by)?.name ?? "Usuário #"+c.by}</Typography>
          <Typography variant="body2" sx={{fontWeight:700}}>{c.status} · {c.owner} · {formatDate(c.due)}</Typography>
          <Typography variant="body2">{c.title}</Typography>
        </Stack>)}
      </>}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack></DialogContent>
    <DialogActions><Button onClick={close} disabled={busy}>Fechar</Button>
      {canEdit && <Button variant="contained" onClick={()=>void save()} disabled={busy || (kind !== "rules" && (!client || !title.trim() || !owner.trim() || !due))}>Salvar</Button>}
    </DialogActions>
  </Dialog>;
}

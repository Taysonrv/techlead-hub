import { useEffect, useState } from "react";
import { Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  LinearProgress, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { LinkOutlined, NotificationsActiveOutlined, NotificationsNoneOutlined, ScheduleOutlined } from "@mui/icons-material";
import { api, getApiErrorMessage } from "../../services/api";
import type { Task, Ticket } from "./portfolio";

type Dates = {requested:boolean;promise:string|null;agreed:string|null;revision:string|null};
type Tracking = {commitment:Dates;following:boolean;sla:string|null};
const endpoint="/implementation/tracking";
const notify = () => window.dispatchEvent(new Event("hub:implementation-refresh"));

export function TrackingPanel({record,editable}:{record:Task|Ticket;editable:boolean}) {
  const {id,client,phase} = record;
  const kind="subject" in record?"ticket":"task";
  const [data,setData]=useState<Tracking|null>(null);
  const [draft,setDraft]=useState<Dates|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState("");
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();
    api.get<Tracking>(endpoint,{params:{kind,id,client,phase},signal:ctrl.signal}).then(({data})=>{
      if(!ctrl.signal.aborted){setData(data);setDraft(data.commitment);setError("");}
    }).catch(e=>{if(!ctrl.signal.aborted)setError(getApiErrorMessage(e,"Acompanhamento indisponível."));});
    return ()=>ctrl.abort();
  },[kind,id,client,phase,reload]);
  async function update(action:"save"|"follow") {
    if(!data || busy)return;
    setBusy(true);setError("");setSaved("");
    try {
      const response=await api.put<Tracking>(endpoint+"/"+action,{kind,id,client,phase,
        ...(action==="save"?draft:{following:!data.following})});
      setData({...data,...response.data});
      if(action==="save"){setDraft(response.data.commitment);setSaved("Compromissos salvos.");}
      else setSaved(response.data.following?"Você receberá os avisos no sino do Hub.":"Acompanhamento encerrado.");
      notify();
    }catch(e){setError(getApiErrorMessage(e,"Não foi possível salvar. Confira os dados."));}
    finally{setBusy(false);}
  }
  const dirty=draft && data && (["promise","agreed","requested"] as const).some(k=>draft[k]!==data.commitment[k]);
  const sla=data?.sla && new Date(data.sla);
  return <Paper variant="outlined" sx={{p:1.75,borderRadius:2,mb:2}}>
    {!data && !error && <LinearProgress/>}
    {error && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={()=>setReload(n=>n+1)}>Recarregar</Button>}>{error}</Alert>}
    {data && draft && <Stack spacing={1.5}>
      <Stack direction="row" sx={{gap:1,flexWrap:"wrap",alignItems:"center",justifyContent:"space-between"}}>
        <Typography variant="subtitle2" sx={{fontWeight:800}}>{kind==="task"?"Prazos e prioridade":"Acompanhamento"}</Typography>
        <Button size="small" disabled={busy} variant={data.following?"outlined":"contained"}
          startIcon={data.following?<NotificationsActiveOutlined/>:<NotificationsNoneOutlined/>}
          onClick={()=>void update("follow")}>{data.following?"Deixar de seguir":"Seguir "+(kind==="task"?"tarefa":"ticket")}</Button>
      </Stack>
      {kind==="task" && <>
        <Stack direction="row" sx={{gap:1,alignItems:"center",flexWrap:"wrap",borderRadius:1.5,p:1.25,bgcolor:"action.hover"}}>
          <ScheduleOutlined color="action" fontSize="small"/>
          <Typography variant="body2" sx={{fontWeight:700,mr:"auto"}}>SLA original</Typography>
          <Typography variant="body2">{sla?sla.toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"})+" · Brasília":"Não informado"}</Typography>
          {sla && "active" in record && record.active && sla.getTime()<Date.now() && <Chip size="small" color="error" label="Vencido"/>}
        </Stack>
        <FormControlLabel sx={{"& .MuiFormControlLabel-label":{fontSize:14}}} control={<Checkbox size="small" disabled={!editable||busy}
          checked={draft.requested} onChange={(_,requested)=>{setDraft({...draft,requested});setSaved("");}}/>} label="Prioridade solicitada ao Desenvolvimento"/>
        <Box sx={{display:"grid",gap:1.5,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,185px),1fr))"}}>
          {(["promise","agreed"] as const).map(key=><TextField key={key} size="small" type="date"
            label={key==="promise"?"Data de promessa":"Prazo combinado"} value={draft[key]??""}
            helperText={key==="promise"?"Previsão do Desenvolvimento":"Acordo da Implantação"}
            slotProps={{inputLabel:{shrink:true},input:{readOnly:!editable||busy}}}
            sx={{"& .MuiOutlinedInput-root":{borderLeft:"4px solid",borderColor:key==="promise"?"#a375e5":"#378be3"}}}
            onChange={e=>{setDraft({...draft,[key]:e.target.value||null});setSaved("");}}/>)}
        </Box>
        {editable && <Button variant="contained" size="small" disabled={busy||!dirty} onClick={()=>void update("save")}>Salvar compromissos</Button>}
      </>}
      {saved && <Typography variant="caption" role="status" color="success.main">{saved}</Typography>}
    </Stack>}
  </Paper>;
}

type Candidate={id:number;subject:string;date:string;openedBy:string;source:string;choices:string[];client:string|null;revision:string|null};
export function MatrixReview({refresh,pending}:{refresh:()=>void;pending?:{name:string;ids:number[]}}) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [rows,setRows]=useState<Candidate[]>([]);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [onlyPending,setOnlyPending]=useState(true);
  const [limit,setLimit]=useState(25);
  async function load(row?:Candidate,client?:string){
    setBusy(true);setError("");
    try {
      if(row){
        await api.put("/implementation/matrix",{id:row.id,revision:row.revision,client:client||null});
        refresh();notify();
      }
      setRows((await api.get<Candidate[]>("/implementation/matrix")).data);
    } catch(e){setError(getApiErrorMessage(e,"Não foi possível atualizar os vínculos."));}
    finally{setBusy(false);}
  }
  const list=rows.filter(r=>(!pending||pending.ids.includes(r.id))&&(!onlyPending||!r.client)&&[r.openedBy,r.subject,r.id,r.client].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <Button variant={pending?"text":"outlined"} color={pending?"warning":"primary"} startIcon={pending?undefined:<LinkOutlined/>}
      aria-label={pending?"Revisar vínculos SIAGRI de "+pending.name:undefined}
      onClick={()=>{setOpen(true);void load();}}>{pending?pending.ids.length+" para revisar":"Vínculos SIAGRI"}</Button>
    <Dialog open={open} onClose={()=>setOpen(false)} fullWidth maxWidth="md">
      <DialogTitle>Atendimentos abertos na SIAGRI{pending && " · "+pending.name}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary">O Hub considera o título e a descrição inicial. Casos sem vínculo ficam fora dos indicadores. A organização no Movidesk é preservada.</Typography>
        <Stack direction={{xs:"column",sm:"row"}} sx={{gap:1.5,my:2}}>
          <TextField size="small" fullWidth label="Opened By, ticket, assunto ou cliente" value={query} onChange={e=>setQuery(e.target.value)}/>
          <FormControlLabel sx={{flexShrink:0}} control={<Checkbox checked={onlyPending} onChange={(_,v)=>setOnlyPending(v)}/>} label="Só sem vínculo"/>
        </Stack>
        {error && <Alert severity="warning" action={<Button onClick={()=>void load()}>Recarregar</Button>}>{error}</Alert>}
        {busy && <LinearProgress/>}
        {!busy && !error && !list.length && <Alert severity="info">Nenhum atendimento para estes filtros.</Alert>}
        {list.slice(0,limit).map(row=><Box key={row.id} sx={{display:"grid",alignItems:"center",gap:2,gridTemplateColumns:{xs:"1fr",sm:"minmax(0,1fr) 40%"},py:1.75,borderBottom:1,borderColor:"divider"}}>
          <Box sx={{overflowWrap:"anywhere"}}>
            <Typography variant="subtitle2">#{row.id} · {row.subject}</Typography>
            <Typography variant="caption" color="text.secondary">Aberto por {row.openedBy} · {row.date.split("-").reverse().join("/")}</Typography>
          </Box>
          <TextField select size="small" disabled={busy} label={"Cliente · "+row.source} value={row.client||"none"}
            onChange={e=>void load(row,e.target.value==="none"?"":e.target.value)}>
            <MenuItem value="none">Sem vínculo</MenuItem>
            {row.source==="Manual" && <MenuItem value="auto">Restaurar identificação automática</MenuItem>}
            {row.choices.map(c=><MenuItem key={c} value={c}>{c}</MenuItem>)}
          </TextField>
        </Box>)}
        {limit<list.length && <Button onClick={()=>setLimit(n=>n+25)}>Mostrar mais · {limit} de {list.length}</Button>}
      </DialogContent>
      <DialogActions><Button onClick={()=>setOpen(false)}>Fechar</Button></DialogActions>
    </Dialog>
  </>;
}

import { ContactEditor, type ContactLog } from "./ContactEditor";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  LinearProgress, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { EventOutlined, HandshakeOutlined, EditOutlined, LinkOutlined, NotificationsActiveOutlined, NotificationsNoneOutlined, ScheduleOutlined } from "@mui/icons-material";
import { api, getApiErrorMessage } from "../../services/api";
import { taskDeadline } from "./taskDates";
import { scopeOf, formatDate, type Task, type Ticket } from "./portfolio";

type Dates = {requested:boolean;promise:string|null;agreed:string|null;revision:string|null};
type TaskPreview = Omit<Dates,"revision"> & {id:number;deliveryScope?:string|null;sla:string|null};
type Tracking = {deliveryScope?:string;log?:ContactLog;linkedTasks?:TaskPreview[];commitment:Dates;following:boolean;sla:string|null};
const endpoint="/implementation/tracking";
const notify = () => window.dispatchEvent(new Event("hub:implementation-refresh"));

export function TaskDates({dates,active,preview=false}:{dates:TaskPreview;active:boolean;preview?:boolean}) {
  const {time,risk}=taskDeadline(dates.deliveryScope?null:dates.sla,active);
  const color = risk==="Vencido" ? "var(--hub-error)" : risk==="Vence hoje" || risk==="Até 2 dias" ? "var(--hub-warning)"
    : risk==="No prazo" ? "var(--hub-success)" : "text.secondary";
  const fields = [
    dates.deliveryScope ? {label:"Previsão de entrega",value:dates.deliveryScope,color:"info.main",icon:<EventOutlined/>} :
    {label:preview?"SLA da tarefa":"SLA original",value:time,color,icon:<ScheduleOutlined/>},
    {label:"Data de promessa",value:dates.promise && formatDate(dates.promise),color:"var(--hub-purple, #9668dc)",icon:<EventOutlined/>},
    {label:"Prazo combinado",value:dates.agreed && formatDate(dates.agreed),color:"info.main",icon:<HandshakeOutlined/>},
  ].filter(f=>!preview || f.value);
  return <Box sx={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,144px),1fr))",gap:1}}>
    {fields.map(({label,value,color,icon},i)=><Box key={label} sx={{minWidth:0}}>
      <Stack direction="row" sx={{gap:.6,alignItems:"center",color:"text.secondary","& svg":{fontSize:16,color}}}>
        {icon}<Typography variant="caption" sx={{fontWeight:650}}>{label}</Typography>
      </Stack>
      <Typography variant="body2" sx={{fontWeight:750,fontVariantNumeric:"tabular-nums",mt:.2}}>{value||"Não definido"}</Typography>
      {i===0 && risk && <Typography variant="caption" sx={{fontWeight:750,color}}>{risk}</Typography>}
    </Box>)}
  </Box>;
}

export function TrackingPanel({record,editable,visible,badges,children}:{
  record:Task|Ticket;editable:boolean;visible:boolean;badges:ReactNode;
  children:(previews:TaskPreview[]|undefined)=>ReactNode;
}) {
  const {id,client,phase} = record;
  const kind="subject" in record?"ticket":"task";
  const [data,setData]=useState<Tracking|null>(null);
  const [draft,setDraft]=useState<Dates|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState("");
  const [editing,setEditing]=useState(false);
  const [reload,setReload]=useState(0);
  const load = visible && !editing;
  useEffect(()=>{
    if (!load) return;
    const ctrl=new AbortController();
    api.get<Tracking>(endpoint,{params:{kind,id,client,phase},signal:ctrl.signal}).then(({data})=>{
      if(!ctrl.signal.aborted){setData(data);setDraft(data.commitment);setError("");}
    }).catch(e=>{if(!ctrl.signal.aborted)setError(getApiErrorMessage(e,"Acompanhamento indisponível."));});
    return ()=>ctrl.abort();
  },[kind,id,client,phase,reload,load,record]);
  async function update(action:"save"|"follow") {
    if(!data || busy)return;
    setBusy(true);setError("");setSaved("");
    try {
      const response=await api.put<Tracking>(endpoint+"/"+action,{kind,id,client,phase,
        ...(action==="save"?draft:{following:!data.following})});
      setData({...data,...response.data});
      if(action==="save"){setEditing(false);setDraft(response.data.commitment);setSaved("Compromissos salvos.");}
      else setSaved(response.data.following?"Você receberá os avisos no sino do Hub.":"Acompanhamento encerrado.");
      notify();
    }catch(e){setError(getApiErrorMessage(e,"Não foi possível salvar. Confira os dados."));}
    finally{setBusy(false);}
  }
  const dirty=draft && data && (["promise","agreed","requested"] as const).some(k=>draft[k]!==data.commitment[k]);
  return <>
    <Stack direction="row" sx={{gap:.8,flexWrap:"wrap",alignItems:"center",mb:1.5}}>
      {badges}
      {data && <Button size="small" sx={{ml:"auto"}} disabled={busy} variant={data.following?"text":"outlined"}
        startIcon={data.following?<NotificationsActiveOutlined/>:<NotificationsNoneOutlined/>}
        onClick={()=>void update("follow")}>{data.following?"Deixar de seguir":"Seguir "+(kind==="task"?"tarefa":"ticket")}</Button>}
    </Stack>
    {!data && !error && <LinearProgress sx={{mb:1}}/>}
    {error && <Alert severity="warning" sx={{mb:1}} action={<Button color="inherit" size="small" onClick={()=>{setEditing(false);setReload(n=>n+1);}}>Recarregar</Button>}>{error}</Alert>}
    {data && draft && "active" in record && <Paper variant="outlined" sx={{p:1.75,borderRadius:2,mb:2}}>
      <Stack spacing={1.5}>
        <Stack direction="row" sx={{gap:1,alignItems:"center",flexWrap:"wrap"}}>
          <Typography variant="subtitle2" sx={{fontWeight:800,mr:"auto"}}>Prazos e prioridade</Typography>
          {editable && !editing && <Button size="small" startIcon={<EditOutlined/>} onClick={()=>{setEditing(true);setSaved("");}}>Editar</Button>}
        </Stack>
        <TaskDates dates={{id,...data.commitment,sla:data.sla,deliveryScope:data.deliveryScope??scopeOf(record)}} active={record.active}/>
        {!editing && <Typography variant="body2" color={data.commitment.requested?"success.main":"text.secondary"}>
          {data.commitment.requested?"Prioridade solicitada ao Desenvolvimento":"Prioridade não solicitada"}
        </Typography>}
        {editable && !editing && data.log && <ContactEditor task={record} log={data.log}
          saved={log=>setData(current=>current && {...current,log})}/>}
        {editable && editing && <>
          <FormControlLabel sx={{"& .MuiFormControlLabel-label":{fontSize:14}}} control={<Checkbox size="small" disabled={busy}
            checked={draft.requested} onChange={(_,requested)=>setDraft({...draft,requested})}/>} label="Prioridade solicitada ao Desenvolvimento"/>
          <Box sx={{display:"grid",gap:1.5,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,185px),1fr))"}}>
            {(["promise","agreed"] as const).map(key=><TextField key={key} size="small" type="date"
              label={key==="promise"?"Data de promessa":"Prazo combinado"} value={draft[key]??""}
              helperText={key==="promise"?"Previsão do Desenvolvimento":"Acordo da Implantação"}
              slotProps={{inputLabel:{shrink:true},input:{readOnly:busy}}}
              sx={{"& .MuiOutlinedInput-root":{borderLeft:"4px solid",borderColor:key==="promise"?"#a375e5":"#378be3"}}}
              onChange={e=>setDraft({...draft,[key]:e.target.value||null})}/>)}
          </Box>
          <Stack direction="row" sx={{gap:1,justifyContent:"end",flexWrap:"wrap"}}>
            <Button size="small" disabled={busy} onClick={()=>{setEditing(false);setDraft(data.commitment);setError("");}}>Cancelar</Button>
            <Button variant="contained" size="small" disabled={busy||!dirty} onClick={()=>void update("save")}>Salvar compromissos</Button>
          </Stack>
        </>}
      </Stack>
    </Paper>}
    {saved && <Typography sx={{mb:1,display:"block"}} variant="caption" role="status" color="success.main">{saved}</Typography>}
    {children(data?.linkedTasks)}
  </>;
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

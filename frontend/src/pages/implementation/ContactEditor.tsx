import { useState } from "react";
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ContentCopyOutlined } from "@mui/icons-material";
import { api, getApiErrorMessage } from "../../services/api";
import { formatDate, type Contact, type Task } from "./portfolio";
import { dateOf, rescheduled, teamsText } from "./operations";

export function CopyText({value,label}:{value:string;label:string}) {
  const [result,setResult]=useState("");
  async function copy(){
    try{await navigator.clipboard.writeText(value);setResult("Copiado");}
    catch{setResult("Selecione e copie o texto abaixo.");}
  }
  return <Box>
    <Button size="small" variant="outlined" disabled={!value} startIcon={<ContentCopyOutlined/>} onClick={()=>void copy()}>{label}</Button>
    {result && <Typography role="status" variant="caption" sx={{ml:1}}>{result}</Typography>}
    {result.startsWith("Selecione") && <TextField value={value} multiline fullWidth slotProps={{input:{readOnly:true}}}/>}
  </Box>;
}

export type ContactLog={revision:string|null;entries:Contact[]};
export function ContactEditor({task,log,saved}:{task:Task;log:ContactLog;saved:(log:ContactLog)=>void}){
  const [kind,setKind]=useState("request");
  const [note,setNote]=useState("");
  const [impact,setImpact]=useState(log.entries.at(-1)?.impact??"");
  const [next,setNext]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  async function save(){
    if(busy||!note.trim())return;
    setBusy(true);setError("");setDone(false);
    try{
      const {data}=await api.put<{log:ContactLog}>("/implementation/tracking/contact",{
        id:task.id,kind:"task",client:task.client,phase:task.phase,contactRevision:log.revision,
        entry:{kind,note,impact,next:next||null},
      });
      saved(data.log);setNote("");setNext("");setDone(true);
      window.dispatchEvent(new Event("hub:implementation-refresh"));
    }catch(e){setError(getApiErrorMessage(e,"Falha ao registrar o contato."));}
    finally{setBusy(false);}
  }
  const history=task.signal?.history??[];
  return <Box component="details" sx={{"& summary":{cursor:"pointer",fontWeight:700,fontSize:14}}}>
    <summary>Cobranças e retornos · {log.entries.length}　 Reprogramações · {rescheduled(task.signal)}</summary>
    <Stack sx={{gap:1.5,mt:2}}>
      <Stack direction={{xs:"column",sm:"row"}} sx={{gap:1}}>
        <TextField select size="small" fullWidth label="Registro" value={kind} onChange={e=>setKind(e.target.value)}>
          <MenuItem value="request">Cobrança realizada</MenuItem><MenuItem value="reply">Retorno do Desenvolvimento</MenuItem>
        </TextField>
        <TextField label="Próxima cobrança" type="date" fullWidth size="small" value={next} onChange={e=>setNext(e.target.value)}
          slotProps={{inputLabel:{shrink:true}}} helperText="Em branco encerra o agendamento anterior."/>
      </Stack>
      <TextField label="O que foi tratado?" size="small" multiline minRows={2} required value={note}
        onChange={e=>{setNote(e.target.value);setDone(false);}} slotProps={{htmlInput:{maxLength:1000}}}/>
      <TextField label="Impacto e justificativa da prioridade" size="small" multiline value={impact}
        onChange={e=>setImpact(e.target.value)} slotProps={{htmlInput:{maxLength:400}}}/>
      <Stack direction="row" sx={{flexWrap:"wrap",gap:1}}>
        <Button size="small" variant="contained" disabled={busy||!note.trim()} onClick={()=>void save()}>Registrar contato</Button>
        <CopyText value={teamsText([task])} label="Copiar para Teams"/>
      </Stack>
      {done && <Alert severity="success">Contato registrado no Hub.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {log.entries.slice().reverse().map((c,i)=><Box key={i} sx={{borderLeft:2,borderColor:c.kind==="reply"?"success.main":"info.main",pl:1.25}}>
        <Typography variant="subtitle2">{dateOf(c.at)} · {c.kind==="reply"?"Retorno":"Cobrança"} · Usuário #{c.by}</Typography>
        <Typography variant="body2" sx={{whiteSpace:"pre-wrap"}}>{c.note}</Typography>
        <Typography variant="caption">{[c.impact,c.next&&"Próxima cobrança em "+formatDate(c.next)].filter(Boolean).join(" · ")}</Typography>
      </Box>)}
      {history.length>0 && <Typography variant="subtitle2">Histórico da promessa</Typography>}
      {history.slice().reverse().map((h,i)=><Typography key={i} variant="body2">{dateOf(h.at)} · {formatDate(h.before)} → {formatDate(h.after)} · {h.by?"Usuário #"+h.by:"Sistema"}</Typography>)}
    </Stack>
  </Box>;
}

import { CopyText } from "./ContactEditor";
import { useState } from "react";
import { Button, Checkbox, Chip, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ForumOutlined } from "@mui/icons-material";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { GridTable, TitleCell } from "./Records";
import { scopeOf, formatDate, recordKey, type Task, type Entry } from "./portfolio";
import { dateOf, dueState, rescheduled, teamsText } from "./operations";

export function Collections({tasks,today,asOf,open}:{tasks:Task[];today:string;asOf:string;open:(item:Entry)=>void}){
  const [keys,setKeys]=useState<string[]>([]);
  const [filter,setFilter]=useState("Todas");
  const list=tasks.filter(t=>t.active).map(t=>({t,d:dueState(t,today,asOf)}))
    .filter(({d,t})=>filter==="Todas" || (filter==="Cobrar hoje" ? d.due : filter==="Sem retorno" ? d.waiting :
      filter==="Em atraso" ? d.overdue : filter==="Reprogramadas"?rescheduled(t.signal)>0:t.signal?.requested))
    .sort((a,b)=>Number(b.d.due)-Number(a.d.due)||Number(b.d.overdue)-Number(a.d.overdue)||a.t.id-b.t.id);
  const selected=list.filter(({t})=>keys.includes(recordKey(t))).map(({t})=>t);
  const all=selected.length===list.length;
  return <ExecutiveSection compact title="Cobranças ao Desenvolvimento" icon={<ForumOutlined/>}
    subtitle="Tarefas ativas do recorte. Abra uma tarefa para registrar a cobrança, o retorno ou a próxima data. A mensagem é copiada sem envio automático."
    action={<TextField select size="small" label="Acompanhamento" value={filter} sx={{minWidth:185}} onChange={e=>{setFilter(e.target.value);setKeys([]);}}>
      {["Todas","Cobrar hoje","Sem retorno","Em atraso","Reprogramadas","Prioridade solicitada"].map(f=><MenuItem key={f} value={f}>{f}</MenuItem>)}
    </TextField>}>
    <Stack direction="row" sx={{gap:1,alignItems:"center",mb:1,flexWrap:"wrap"}}>
      <Button size="small" disabled={!list.length} onClick={()=>setKeys(all?[]:list.map(({t})=>recordKey(t)))}>{all && list.length?"Limpar seleção":"Selecionar todas"}</Button>
      <CopyText label={"Copiar para Teams · "+selected.length} value={selected.length?teamsText(selected):""}/>
    </Stack>
    <GridTable labels={["","Tarefa / cliente","Situação","SLA / escopo","Promessa","Combinado","Última cobrança","Próxima","Reprogramações"]} rows={list.map(({t,d})=>{
      const key=recordKey(t),selected=keys.includes(key),s=t.signal;
      return {id:key,open:()=>open(t),cells:[
        <Checkbox key="c" size="small" checked={selected} slotProps={{input:{"aria-label":"Selecionar tarefa "+t.id}}}
          onChange={()=>setKeys(selected?keys.filter(k=>k!==key):[...keys,key])}/>,
        <TitleCell key="t" record={t} select={open}/>,
        <Stack key="s"><Chip size="small" label={d.label} color={d.overdue||t.blocked?"error":d.due||d.waiting?"warning":"default"}/>
          <Typography variant="caption">{t.owner||"Sem responsável"}</Typography></Stack>,
        scopeOf(t)??dateOf(s?.sla),formatDate(s?.promise),formatDate(s?.agreed),dateOf(s?.lastRequest),formatDate(s?.lastContact?.next),rescheduled(s)]};
    })}/>
  </ExecutiveSection>;
}

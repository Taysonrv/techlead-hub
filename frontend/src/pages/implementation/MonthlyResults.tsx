import { useState } from "react";
import { Box, Button, Chip, Stack, Typography, useTheme, TextField, MenuItem } from "@mui/material";
import { QueryStatsRounded } from "@mui/icons-material";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { formatDate, type months } from "./portfolio";
import { GridTable } from "./Records";

type Range = "six"|"period"|"year";
type Props = {
  rows:ReturnType<typeof months>; from:string; to:string; mode:Range;
  toggle:(v:Range)=>void; drill:(group:string,from:string,to:string)=>void;
};
export function MonthlyResults({rows,from,to,mode,toggle,drill}:Props){
  const theme=useTheme();
  const [table,setTable]=useState(false);
  const blue=theme.palette.mode==="dark"?"#77baff":"#175fac";
  const green=theme.palette.mode==="dark"?"#47d6aa":"#087654";
  const chart=rows.map(m=>({...m,label:new Date(m.month+"-01T12:00:00Z").toLocaleDateString("pt-BR",{month:"short",year:"2-digit"}).replace(". de ","/")}));
  const balance=chart.reduce((total,m)=>total+m.opened-m.solved,0);
  function show(index:number,kind:"opened"|"solved"){
    const m=chart[index];
    if(!m || !m[kind])return;
    const last=new Date(m.month+"-01T00:00:00Z");
    last.setUTCMonth(last.getUTCMonth()+1,0);
    const end=last.toISOString().slice(0,10);
    drill(kind==="opened"?"Abertos no período":"Resolvidos",from.slice(0,7)===m.month?from:m.month+"-01",end>to?to:end);
  }
  return <ExecutiveSection title="Evolução mensal de atendimentos" compact icon={<QueryStatsRounded />}
    subtitle={formatDate(from)+" a "+formatDate(to)+" · A abertura conta no mês de criação e a solução no mês em que ocorreu, mesmo para chamados anteriores."}
    action={<TextField select size="small" label="Intervalo do gráfico" value={mode} onChange={e=>toggle(e.target.value as Range)} sx={{minWidth:190}}>
      <MenuItem value="period">Período do painel</MenuItem><MenuItem value="six">Últimos 6 meses</MenuItem><MenuItem value="year">Ano atual</MenuItem>
    </TextField>}>
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{gap:2,alignItems:"center",flexWrap:"wrap"}}>
        {[[blue,"Aberturas"],[green,"Soluções"]].map(([color,label])=><Typography key={label} variant="body2" sx={{fontWeight:750}}>
          <Box component="span" sx={{display:"inline-block",bgcolor:color,width:10,height:10,borderRadius:.6,mr:.75}}/>{label} · {chart.reduce((sum,r)=>sum+(label==="Aberturas"?r.opened:r.solved),0)}
        </Typography>)}
        <Chip size="small" variant="outlined" color={balance>0?"warning":balance<0?"success":"default"}
          label={balance===0?"Mesmo número de aberturas e soluções":Math.abs(balance)+(balance>0?" a mais em aberturas":" a mais em soluções")}/>
      </Stack>
      {chart.some(m=>m.opened||m.solved)?<Box sx={{height:235,minWidth:0}} role="group" aria-label="Comparação de aberturas e soluções por mês">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart} margin={{top:10,right:8,bottom:0,left:0}}>
            <CartesianGrid vertical={false} strokeDasharray="3 4" stroke={theme.palette.divider}/>
            <XAxis dataKey="label" tick={{fill:theme.palette.text.secondary,fontSize:12}} axisLine={false} tickLine={false}/>
            <YAxis width={36} allowDecimals={false} tick={{fill:theme.palette.text.secondary,fontSize:12}} axisLine={false} tickLine={false}/>
            <Tooltip cursor={{fill:theme.palette.action.hover}} contentStyle={{backgroundColor:theme.palette.background.paper,border:"1px solid "+theme.palette.divider,borderRadius:10}}/>
            {(["opened","solved"] as const).map((key,i)=><Bar key={key} name={i?"Soluções":"Aberturas"} dataKey={key} fill={i?green:blue}
              radius={[5,5,0,0]} maxBarSize={52} cursor="pointer" isAnimationActive={false} onClick={(_,index)=>show(index,key)}/>)}
          </BarChart>
        </ResponsiveContainer>
      </Box>:<Typography color="text.secondary" variant="body2">Sem aberturas ou soluções no intervalo.</Typography>}
      <Box sx={{display:"flex",gap:1,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"}}>
        <Typography variant="caption" color="text.secondary">Selecione uma barra para ver os chamados. A diferença entre os volumes não representa o total pendente.</Typography>
        <Button size="small" aria-expanded={table} onClick={()=>setTable(!table)}>{table?"Ocultar tabela":"Ver números, SLA e tempo médio"}</Button>
      </Box>
      {table&&<GridTable numericSummary labels={["Mês","Aberturas","Soluções","Diferença","SLA","Cobertura","Tempo médio"]} rows={chart.map((m,i)=>({
        id:m.month,cells:[m.label,...(["opened","solved"] as const).map(k=><Button key={k} disabled={!m[k]} onClick={()=>show(i,k)}>{m[k]}</Button>),
          m.opened-m.solved,m.sla,m.coverage,m.average]}))}/>}
    </Stack>
  </ExecutiveSection>;
}

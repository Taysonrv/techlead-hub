import { useState } from "react";
import { Box, Button, Chip, Stack, Typography, useTheme } from "@mui/material";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CardBase, CardPeriodHeader } from "../../components/DashboardCards";
import { type Explore, formatDate, type months,type implementationSeries } from "./portfolio";
import { GridTable } from "./Records";

type Props = {
  rows:ReturnType<typeof months>; from:string; to:string;
  series:ReturnType<typeof implementationSeries>;
  explore:Explore;
};
export function MonthlyResults({rows,from,to,series,explore}:Props){
  const theme=useTheme();
  const [table,setTable]=useState(false);
  const blue=theme.palette.mode==="dark"?"#77baff":"#175fac";
  const green=theme.palette.mode==="dark"?"#47d6aa":"#087654";
  const {daily,points:chart}=series;
  const balance=chart.reduce((total,m)=>total+m.opened-m.solved,0);
  function show(key:string,kind:"opened"|"solved"){
    const label = kind==="opened" ? "Aberturas" : "Soluções";
    explore(label+" · "+formatDate(key),series.records(kind,key));
  }
  return <CardBase>
    <CardPeriodHeader title={daily?"Aberturas e soluções por dia":"Evolução mensal de atendimentos"}
      subtitle={formatDate(from)+" a "+formatDate(to)+" · Cada evento conta na data em que ocorreu."}/>
    <Stack spacing={1.5}>
      <Stack direction="row" sx={{gap:1.5,justifyContent:"center",my:1.5,alignItems:"center",flexWrap:"wrap"}}>
        {([[blue,"Aberturas","opened"],[green,"Soluções","solved"]] as const).map(([color,label,metric])=>
          <Button key={label} size="small" sx={{fontWeight:750,color:"text.primary"}} disabled={!series.sets[metric].length}
            onClick={()=>explore(label,series.sets[metric])}>
          <Box component="span" sx={{display:"inline-block",bgcolor:color,width:10,height:10,borderRadius:.6,mr:.75}}/>{label} · {series.sets[metric].length}
        </Button>)}
        <Chip size="small" variant="outlined" color={balance>0?"warning":balance<0?"success":"default"}
          label={balance===0?"Mesmo número de aberturas e soluções":Math.abs(balance)+(balance>0?" a mais em aberturas":" a mais em soluções")}/>
      </Stack>
      {chart.some(m=>m.opened||m.solved)?<Box sx={{height:220,minWidth:0}} role="group" aria-label={daily?"Aberturas e soluções por dia":"Aberturas e soluções por mês"}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart} margin={{top:10,right:8,bottom:0,left:0}}>
            <CartesianGrid vertical={false} strokeDasharray="3 4" stroke={theme.palette.divider}/>
            <XAxis dataKey="label" tick={{fill:theme.palette.text.secondary,fontSize:12}} axisLine={false} tickLine={false}/>
            <YAxis width={36} allowDecimals={false} tick={{fill:theme.palette.text.secondary,fontSize:12}} axisLine={false} tickLine={false}/>
            <Tooltip cursor={{fill:theme.palette.action.hover}} contentStyle={{backgroundColor:theme.palette.background.paper,border:"1px solid "+theme.palette.divider,borderRadius:10}}/>
            {(["opened","solved"] as const).map((key,i)=><Bar key={key} name={i?"Soluções":"Aberturas"} dataKey={key} fill={i?green:blue}
              radius={[5,5,0,0]} maxBarSize={52} cursor="pointer" isAnimationActive={false} onClick={(_,index)=>show(chart[index].key,key)}/>)}
          </BarChart>
        </ResponsiveContainer>
      </Box>:<Typography color="text.secondary" variant="body2">Sem aberturas ou soluções no intervalo.</Typography>}
      <Box sx={{display:"flex",gap:1,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"}}>
        <Typography variant="caption" color="text.secondary">Selecione uma barra para ver os chamados. A diferença entre os volumes não representa o total pendente.</Typography>
        <Button size="small" aria-expanded={table} onClick={()=>setTable(!table)}>{table?"Ocultar tabela":"Ver tabela mensal e SLA"}</Button>
      </Box>
      {table&&<GridTable numericSummary labels={["Mês","Aberturas","Soluções","Diferença","SLA","Cobertura","Tempo médio"]} rows={rows.map(m=>({
        id:m.month,cells:[m.month.split("-").reverse().join("/"),...(["opened","solved"] as const).map(k=><Button key={k} disabled={!m[k]} onClick={()=>show(m.month,k)}>{m[k]}</Button>),
          m.opened-m.solved,
          <Button key="sla" disabled={!m.measured} onClick={()=>explore("SLA · "+formatDate(m.month),series.records("measured",m.month))}>{m.sla}</Button>,
          <Button key="coverage" disabled={!m.solved} onClick={()=>show(m.month,"solved")}>{m.measured} de {m.solved}</Button>,
          <Button key="avg" disabled={!m.timed} onClick={()=>explore("Tempo médio · "+formatDate(m.month),
            series.sets.solved.filter(t=>t.completed?.startsWith(m.month)&&Number.isFinite(t.hours)))}>{m.average}</Button>]}))}/>}
    </Stack>
  </CardBase>;
}

import { useMemo, useState } from "react";
import {
  Box, Button, Chip, Checkbox, FormControl, FormControlLabel, InputLabel, Link, Menu, MenuItem, Select,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination,
  TableRow, TextField, Tooltip, Typography,
} from "@mui/material";
import { SelectableDonut, SelectableHorizontalBars, SelectableLines } from "./ExecutiveChartControls";
import { ExecutiveSection } from "./ExecutiveSection";
import { KpiCard } from "./KpiCard";
import { KpiGrid } from "./KpiGrid";
import type { BomJesusExecutiveAudit } from "./BomJesusExecutiveDashboard";
import { coordinationGrainAdjective, formatCoordinationRange, type groupCoordinationTimeline } from "../utils/coordinationPeriod";
import { aliareColors } from "../theme/theme";
import { analyticalPanelSx } from "../theme/layoutTokens";

export type ClientManagementTicket = {
  id:number; subject:string; createdDate:string; client:string; category:string;
  status:string; baseStatus:string|null; owner:string|null; ownerTeam:string|null; serviceContext:string;
  taskNumber:number|null; taskState:string; deliveredVersion:string;
  isCorrectionTask:boolean; supportOlaBreached:boolean|null;
  olaStatus?:"ALERTA"|"DENTRO"|"NAO_MENSURAVEL"|"CANCELADA";
};
export type ClientDimension="client"|"owner"|"category"|"status"|"service";
type Dimension=ClientDimension;
type Measure="tickets"|"bugs"|"corrections"|"olaAlerts";
const dims:ReadonlyArray<{key:Dimension;label:string}>=[
  {key:"client",label:"Cliente da carteira"},
  {key:"owner",label:"Analista responsável"}, {key:"category",label:"Categoria atual"},
  {key:"status",label:"Situação do atendimento"}, {key:"service",label:"Rotina / serviço"},
];
const measures:ReadonlyArray<{key:Measure;label:string}>=[
  {key:"tickets",label:"Quantidade de tickets"}, {key:"bugs",label:"Categoria Bug"},
  {key:"corrections",label:"Correções vinculadas"}, {key:"olaAlerts",label:"Alertas de OLA"},
];
const dimensionOf=(r:ClientManagementTicket,dim:Dimension):string=>{
  if(dim==="client")return r.client?.trim()||"Sem cliente";
  if(dim==="owner")return r.owner?.trim()||"Não atribuído";
  if(dim==="category")return r.category?.trim()||"Sem categoria";
  if(dim==="status")return r.status?.trim()||"Sem situação";
  const context=r.serviceContext?.split(" / ").map(x=>x.trim()).filter(Boolean)??[];
  return context.length ? (context.length>1?context[1]!:context[0]!) : "Não classificado";
};
const measured=(r:ClientManagementTicket,m:Measure):number=>{
  if(m==="bugs")return r.category.toLocaleLowerCase("pt-BR").trim()==="bug"?1:0;
  if(m==="corrections")return r.isCorrectionTask?1:0;
  if(m==="olaAlerts")return r.olaStatus==="ALERTA"?1:0;
  return 1;
};
const rankTickets=(rows:ClientManagementTicket[],dim:Dimension,measure:Measure="tickets")=>{
  const groups=new Map<string,{name:string;tickets:number;value:number;corrections:number;olaAlerts:number}>();
  for(const r of rows){
    const name=dimensionOf(r,dim);
    const row=groups.get(name)??{name,tickets:0,value:0,corrections:0,olaAlerts:0};
    row.tickets++;row.value+=measured(r,measure);row.corrections+=measured(r,"corrections");row.olaAlerts+=measured(r,"olaAlerts");
    groups.set(name,row);
  }
  return [...groups.values()].sort((a,b)=>b.value-a.value||b.tickets-a.tickets||a.name.localeCompare(b.name,"pt-BR"));
};
const number=(n:number)=>n.toLocaleString("pt-BR");
const formatDate=(iso:string)=>new Date(iso).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"});
const ticketLink=(id:number)=><Link href={`/tickets?movidesk=${id}`} underline="hover" sx={{fontWeight:700}}>#{id}</Link>;
const panelSx = { ...analyticalPanelSx, height: "auto", p: { xs: 1.5, md: 2 } } as const;
const rankingGridSx = {
  display: "grid",
  gridTemplateColumns: { xs: "minmax(0,1fr)", lg: "repeat(2,minmax(0,1fr))" },
  gap: 2,
  "& > :last-child:nth-of-type(odd)": { gridColumn: "1 / -1" },
};
function RankedTable({rows,title,metric="tickets",onInspect}:{rows:ClientManagementTicket[];title:Dimension;metric?:Measure;onInspect?:ClientInspect}){
  const ranking=rankTickets(rows,title,metric);
  const [hidden,setHidden]=useState<string[]>([]);
  const [menuAnchor,setMenuAnchor]=useState<HTMLElement|null>(null);
  const shown=ranking.filter(x=>!hidden.includes(x.name));
  const top=shown.slice(0,10);
  const label=dims.find(x=>x.key===title)?.label??title;
  const measureLabel=measures.find(x=>x.key===metric)?.label??metric;
  const total=shown.reduce((sum,item)=>sum+item.value,0);
  const shownLabel = shown.length === ranking.length
    ? `${number(top.length)} de ${number(ranking.length)} grupos no recorte`
    : `${number(top.length)} de ${number(shown.length)} selecionados · ${number(ranking.length)} no recorte`;
  return <Box sx={panelSx}>
    <Stack direction="row" sx={{justifyContent:"space-between",alignItems:"center",mb:1.5}}>
      <Box><Typography variant="subtitle1" sx={{fontWeight:750}}>Ranking por {label.toLocaleLowerCase("pt-BR")}</Typography>
        <Typography variant="caption" color="text.secondary">{shownLabel}</Typography></Box>
      <Button size="small" variant="outlined" sx={{textTransform:"none"}} onClick={e=>setMenuAnchor(e.currentTarget)}>Campos</Button>
      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={()=>setMenuAnchor(null)}
        slotProps={{paper:{sx:{maxWidth:"min(90vw,420px)",maxHeight:370}}}}>
        <MenuItem onClick={()=>setHidden([])}>Selecionar todos</MenuItem>
        <MenuItem onClick={()=>setHidden(ranking.map(x=>x.name))}>Desmarcar todos</MenuItem>
        {ranking.map(item=><MenuItem key={item.name}
          onClick={()=>setHidden(current=>current.includes(item.name)?current.filter(k=>k!==item.name):[...current,item.name])}
          sx={{whiteSpace:"normal"}}>
          <Checkbox size="small" checked={!hidden.includes(item.name)}/>
          {item.name}
        </MenuItem>)}
      </Menu>
    </Stack>
    <TableContainer sx={{maxHeight:340}}><Table stickyHeader size="small"
      sx={{ tableLayout:"fixed",minWidth:365,"& .MuiTableCell-root":{px:1} }}>
      <colgroup>
        <col style={{ width: 30 }} /><col /><col style={{ width: 65 }} />
        <col style={{ width: 91 }} /><col style={{ width: 102 }} />
      </colgroup>
      <TableHead><TableRow>{["#","Grupo","Tickets",metric==="tickets"?"Correções":measureLabel,"Participação"].map((heading,index)=>
        <TableCell key={heading} align={index > 1 ? "right" : "left"} sx={{fontWeight:750,overflowWrap:"anywhere"}}>{heading}</TableCell>
      )}</TableRow></TableHead>
      <TableBody>{top.map((r,i)=><TableRow hover key={r.name}>
        <TableCell sx={{color:"text.secondary"}}>{i+1}</TableCell>
        <TableCell sx={{maxWidth:215}}>
          <Tooltip title={r.name}><Button size="small" color="inherit" onClick={()=>onInspect?.("Ranking — "+label+": "+r.name,rows.filter(ticket=>dimensionOf(ticket,title)===r.name && (metric==="tickets"||measured(ticket,metric)>0)))}
            sx={{textTransform:"none",p:0,justifyContent:"flex-start",textAlign:"left",fontSize:12,fontWeight:500,minWidth:0,maxWidth:"100%"}}>
            <Box component="span" sx={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.name}</Box>
          </Button></Tooltip>
        </TableCell>
        <TableCell align="right">{number(r.tickets)}</TableCell><TableCell align="right">{number(metric==="tickets"?r.corrections:r.value)}</TableCell>
        <TableCell align="right">{total?(r.value/total*100).toLocaleString("pt-BR",{maximumFractionDigits:1}):"0"}%</TableCell>
      </TableRow>)}</TableBody>
    </Table></TableContainer>
    {!shown.length&&<Typography sx={{py:3,textAlign:"center"}} color="text.secondary">{ranking.length?"Nenhum grupo selecionado.":"Sem registros no período."}</Typography>}
  </Box>;
}

export type ClientInspect=(title:string,tickets:ClientManagementTicket[])=>void;
export type ClientManagementTimeline = ReturnType<typeof groupCoordinationTimeline<ClientManagementTicket>>;

const volumeSeries = [
  { key: "tickets", name: "Atendimentos", color: "#197350" },
  { key: "corrections", name: "Correções", color: "#316885" },
];
const olaSeries = [
  { key: "olaAlerts", name: "Alertas OLA", color: "#BD7229" },
  { key: "corrections", name: "Correções", color: "#197350" },
];

export function ClientManagementTrend({ title, timeline, showOla = false, onInspect }: {
  title: string;
  timeline: ClientManagementTimeline;
  showOla?: boolean;
  onInspect?: ClientInspect;
}) {
  const series = showOla ? olaSeries : volumeSeries;
  const data = timeline.buckets.map(bucket => ({
    month: bucket.startDate,
    label: bucket.label,
    tickets: bucket.items.length,
    corrections: bucket.items.filter(ticket => ticket.isCorrectionTask).length,
    olaAlerts: bucket.items.filter(ticket => ticket.olaStatus === "ALERTA").length,
  }));

  return <ExecutiveSection
    title={title}
    subtitle={showOla ? "Alertas preliminares e correções pela abertura do atendimento" : "Atendimentos pela data de abertura e correções técnicas vinculadas"}
    accent={showOla ? aliareColors.warning : aliareColors.green}
    compact
  >
    <SelectableLines title="" description="" embedded data={data} series={series}
      emptyMessage="Nenhum atendimento no recorte selecionado."
      onInspect={onInspect && ((key, seriesKey) => {
        const bucket = timeline.buckets.find(item => item.startDate === key);
        const selected = series.find(item => item.key === seriesKey);
        if (!bucket || !selected) return;
        const tickets = bucket.items.filter(ticket => {
          if (seriesKey === "corrections") return ticket.isCorrectionTask;
          if (seriesKey === "olaAlerts") return ticket.olaStatus === "ALERTA";
          return true;
        });
        onInspect(`${selected.name} · ${formatCoordinationRange(bucket)}`, tickets);
      })}
    />
  </ExecutiveSection>;
}

export function ClientManagementOverview({rows,audit,timeline,onInspect}:{rows:ClientManagementTicket[];audit:BomJesusExecutiveAudit;timeline:ClientManagementTimeline;onInspect?:ClientInspect}){
  const categoryRanking=useMemo(()=>rankTickets(rows,"category"),[rows]);
  const correctionsByTicket=useMemo(()=>new Map(audit.corrections.rows.map(x=>[x.ticketId,x.outcome])),[audit]);
  const inspect=(title:string,filter:(r:ClientManagementTicket)=>boolean)=>onInspect?.(title,rows.filter(filter));
  return <Stack spacing={2}>
    <KpiGrid>
      <KpiCard density="compact" title="Tickets do período" value={number(rows.length)} subtitle="Aberturas Movidesk"
        info="Atendimentos abertos no período aplicado para o cliente ou carteira selecionada." accent={aliareColors.info}
        onClick={() => onInspect?.("Todos os atendimentos", rows)} />
      <KpiCard density="compact" title="Categorias Bug" value={number(audit.matrix.bugCategory)} subtitle="Categoria atual Movidesk"
        info="Atendimentos que estão classificados como Bug no Movidesk." accent={aliareColors.info}
        onClick={() => inspect("Categoria Bug", row => row.category.toLocaleLowerCase("pt-BR").trim() === "bug")} />
      <KpiCard density="compact" title="Correções vinculadas" value={number(audit.corrections.tickets)}
        subtitle={number(audit.corrections.distinctTasks) + " Tasks distintas"}
        info="Quantidade de tickets vinculados a uma Task de correção técnica." onClick={() => inspect("Correções vinculadas", row => row.isCorrectionTask)} />
      <KpiCard density="compact" title="Correções concluídas" value={number(audit.corrections.concluded)}
        subtitle={number(audit.corrections.concludedWithVersion) + " com versão"}
        info="Correções vinculadas com Task concluída no Azure." onClick={() => inspect("Correções concluídas", row => correctionsByTicket.get(row.id) === "CONCLUIDA")} />
      <KpiCard density="compact" title="OLA no prazo" value={audit.ola.withinTargetPercent === null ? "N/D" : audit.ola.withinTargetPercent.toLocaleString("pt-BR") + "%"}
        subtitle={number(audit.ola.measured) + " casos mensuráveis"} info="Percentual do OLA de suporte dentro do limite entre os casos mensuráveis."
        onClick={() => inspect("OLA dentro da meta", row => row.olaStatus === "DENTRO")} />
      <KpiCard density="compact" title="Alertas de OLA" value={number(audit.ola.alerts)} subtitle="Excedentes preliminares"
        info="Casos com OLA de suporte acima da meta, sujeitos à auditoria." accent={aliareColors.warning}
        onClick={() => inspect("Alertas de OLA", row => row.olaStatus === "ALERTA")} />
    </KpiGrid>
    <ClientManagementTrend title={`Evolução ${coordinationGrainAdjective[timeline.grain]} de atendimentos e correções`} timeline={timeline} onInspect={onInspect}/>
    <SelectableHorizontalBars
      title="Composição dos atendimentos por categoria"
      description="Categorias atuais do Movidesk • marque/desmarque campos e clique em uma barra"
      parts={categoryRanking.map((r,i)=>({name:r.name,value:r.tickets,color:["#197350","#F26727","#CDD936","#316885","#819888","#8A69A5","#D9A244","#9A5751"][i%8]!}))}
      onInspect={name=>inspect("Categoria: "+name,r=>dimensionOf(r,"category")===name)}
    />
    <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",md:"1fr 1fr"},gap:2}}>
      <SelectableDonut title="Situação das correções"
        description="Distribuição das correções vinculadas às Tasks do Azure"
        parts={[
          {name:"Concluídas",value:audit.corrections.concluded,color:"#197350"},
          {name:"Em andamento",value:audit.corrections.open,color:"#F26727"},
          {name:"Canceladas",value:audit.corrections.cancelled,color:"#CDD936"},
        ]}
        onInspect={name=>inspect("Correções — "+name,r=>correctionsByTicket.get(r.id)===(name==="Concluídas"?"CONCLUIDA":name==="Canceladas"?"CANCELADA":"EM_ABERTO"))}
      />
      <SelectableDonut title="OLA do Suporte"
        description="Avaliação preliminar: criação da Task como marco aproximado de passagem"
        parts={[
          {name:"Dentro da meta",value:audit.ola.onTime,color:"#197350"},
          {name:"Alerta",value:audit.ola.alerts,color:"#F26727"},
          {name:"Não mensurável",value:audit.ola.unmeasurable,color:"#CDD936"},
          {name:"Canceladas",value:audit.ola.cancelled,color:"#316885"},
        ]}
        onInspect={name=>inspect("OLA — "+name,r=>r.olaStatus===(name==="Dentro da meta"?"DENTRO":name==="Alerta"?"ALERTA":name==="Canceladas"?"CANCELADA":"NAO_MENSURAVEL"))}
      />
    </Box>
    <Box sx={rankingGridSx}>
      {new Set(rows.map(r=>r.client)).size>1&&<RankedTable rows={rows} title="client" onInspect={onInspect}/>}
      <RankedTable rows={rows} title="status" onInspect={onInspect}/>
      <RankedTable rows={rows} title="service" onInspect={onInspect}/>
      <RankedTable rows={rows} title="owner" onInspect={onInspect}/>
    </Box>
    <Typography variant="caption" color="text.secondary">
      Os percentuais dos rankings consideram os grupos selecionados.
    </Typography>
  </Stack>;
}
export function ClientManagementRankings({rows,onInspect}:{rows:ClientManagementTicket[];onInspect?:ClientInspect}){
  const [metric,setMetric]=useState<Measure>("tickets");
  return <Stack spacing={2}>
    <Stack direction={{xs:"column",sm:"row"}} sx={{alignItems:{sm:"center"},justifyContent:"space-between",gap:1}}>
      <Box><Typography variant="h6" sx={{fontWeight:750}}>Ranking operacional</Typography>
        <Typography variant="body2" color="text.secondary">Participação calculada no universo selecionado; grupos não são uma nota de desempenho individual.</Typography></Box>
      <TextField select size="small" value={metric} label="Medida" onChange={e=>setMetric(e.target.value as Measure)} sx={{minWidth:240}}>
        {measures.map(x=><MenuItem key={x.key} value={x.key}>{x.label}</MenuItem>)}
      </TextField>
    </Stack>
    <Box sx={rankingGridSx}>
      {dims.map(d=><RankedTable key={d.key} rows={rows} title={d.key} metric={metric} onInspect={onInspect}/>)}
    </Box>
  </Stack>;
}
export function ClientManagementTickets({rows,initialFilter,onInspect}:{rows:ClientManagementTicket[];initialFilter?:{dimension:Dimension;value:string}|null;onInspect?:ClientInspect}){
  const [search,setSearch]=useState("");
  const [category,setCategory]=useState("TODAS");
  const [page,setPage]=useState(0);
  const [pageSize,setPageSize]=useState(15);
  const [sort,setSort]=useState<"newest"|"oldest"|"ticket">("newest");
  const categories=useMemo(()=>[...new Set(rows.map(x=>x.category||"Sem categoria"))].sort((a,b)=>a.localeCompare(b,"pt-BR")),[rows]);
  const listed=useMemo(()=>{
    const query=search.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
    const filtered=rows.filter(r=>(category==="TODAS"||(r.category||"Sem categoria")===category)
      &&(!initialFilter||dimensionOf(r,initialFilter.dimension)===initialFilter.value)
      &&(!query||[r.id,r.subject,r.owner,r.category,r.status,r.taskNumber].some(v=>
        String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(query))));
    return [...filtered].sort((a,b)=>sort==="ticket"?b.id-a.id:sort==="oldest"?
      a.createdDate.localeCompare(b.createdDate):b.createdDate.localeCompare(a.createdDate));
  },[rows,category,initialFilter,search,sort]);
  const shown=listed.slice(page*pageSize,(page+1)*pageSize);
  return <Box sx={panelSx}>
    <Stack direction={{xs:"column",md:"row"}} sx={{justifyContent:"space-between",gap:2,mb:2}}>
      <Box><Typography variant="h6" sx={{fontWeight:750}}>Lista de atendimentos</Typography>
        <Typography variant="body2" color="text.secondary">{number(listed.length)} tickets • clique no número para consultar o atendimento</Typography>
        {initialFilter&&<Chip size="small" color="info" variant="outlined" sx={{mt:.7}} label={`${dims.find(d=>d.key===initialFilter.dimension)?.label}: ${initialFilter.value}`}/>}
      </Box>
      <Stack direction="row" sx={{gap:1,flexWrap:"wrap"}}>
        <TextField size="small" label="Buscar ticket, assunto, Task" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} sx={{minWidth:245}}/>
        <TextField select size="small" label="Categoria" value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}} sx={{minWidth:160}}>
          <MenuItem value="TODAS">Todas</MenuItem>{categories.map(x=><MenuItem key={x} value={x}>{x}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Ordenar" value={sort} onChange={e=>{setSort(e.target.value as "newest"|"oldest"|"ticket");setPage(0);}} sx={{minWidth:155}}>
          <MenuItem value="newest">Mais recentes</MenuItem><MenuItem value="oldest">Mais antigos</MenuItem><MenuItem value="ticket">Número do ticket</MenuItem>
        </TextField>
      </Stack>
    </Stack>
    <TableContainer sx={{maxHeight:590}}><Table stickyHeader size="small" sx={{minWidth:920}}>
      <TableHead><TableRow>{["Abertura","Ticket","Assunto","Categoria","Responsável","Situação","Task Azure","OLA Suporte"].map(label=>
        <TableCell key={label} sx={{fontWeight:750,backgroundColor:"action.hover"}}>{label}</TableCell>)}</TableRow></TableHead>
      <TableBody>{shown.map((r,i)=><TableRow key={r.id} hover onClick={()=>onInspect?.("Atendimento #"+r.id,[r])} sx={{backgroundColor:i%2?"action.hover":"transparent",cursor:"pointer"}}>
        <TableCell sx={{whiteSpace:"nowrap"}}>{formatDate(r.createdDate)}</TableCell>
        <TableCell>{ticketLink(r.id)}</TableCell><TableCell sx={{minWidth:230,maxWidth:340}}>{r.subject}</TableCell>
        <TableCell>{r.category||"—"}</TableCell><TableCell>{r.owner||"—"}</TableCell>
        <TableCell>{r.status||"—"}</TableCell><TableCell>{r.taskNumber??"—"}</TableCell>
        <TableCell>{!r.isCorrectionTask?"—":r.olaStatus==="CANCELADA"?"Task cancelada":
          r.olaStatus==="NAO_MENSURAVEL"||!r.olaStatus?"Sem medição":
          r.olaStatus==="ALERTA"?<Chip label="Alerta preliminar" color="warning" size="small"/>:
          <Chip label="Dentro da meta" color="success" variant="outlined" size="small"/>}</TableCell>
      </TableRow>)}</TableBody>
    </Table></TableContainer>
    {!listed.length&&<Typography sx={{textAlign:"center",py:3}} color="text.secondary">Nenhum atendimento corresponde aos filtros.</Typography>}
    <TablePagination component="div" count={listed.length} page={page} onPageChange={(_,v)=>setPage(v)} rowsPerPage={pageSize}
      onRowsPerPageChange={e=>{setPageSize(Number(e.target.value));setPage(0);}} rowsPerPageOptions={[15,30,50]}
      labelRowsPerPage="Linhas por página" labelDisplayedRows={({from,to,count})=>`${from}–${to} de ${count}`}/>
  </Box>;
}
export function ClientManagementPivot({rows,onInspect}:{rows:ClientManagementTicket[];onInspect?:ClientInspect}){
  const [rowDim,setRowDim]=useState<Dimension>("owner");
  const [colDim,setColDim]=useState<Dimension>("category");
  const [measure,setMeasure]=useState<Measure>("tickets");
  const [onlyTop,setOnlyTop]=useState("10");
  const [hiddenColumns,setHiddenColumns]=useState<string[]>([]);
  const choices=useMemo(()=>rankTickets(rows,colDim,measure).slice(0,10).map(x=>x.name),[rows,colDim,measure]);
  const aggregate=useMemo(()=>{
    const rowTotals=rankTickets(rows,rowDim,measure);
    const colTotals=rankTickets(rows,colDim,measure);
    const maxCols=10;
    const selectedColumns=colTotals.slice(0,maxCols).map(x=>x.name).filter(name=>!hiddenColumns.includes(name));
    const selectedRows=onlyTop==="all"?rowTotals:rowTotals.slice(0,Number(onlyTop));
    const matrix=selectedRows.map(row=>{
      const byCol=new Map<string,number>();
      rows.filter(x=>dimensionOf(x,rowDim)===row.name).forEach(x=>{
        const col=dimensionOf(x,colDim);
        byCol.set(col,(byCol.get(col)||0)+measured(x,measure));
      });
      const named=selectedColumns.map(x=>byCol.get(x)||0);
      return {name:row.name,values:named,others:row.value-named.reduce((a,b)=>a+b,0),total:row.value};
    });
    const total=rows.reduce((sum,r)=>sum+measured(r,measure),0);
    const byColumn=selectedColumns.map((c)=>rows.filter(r=>dimensionOf(r,colDim)===c).reduce((n,r)=>n+measured(r,measure),0));
    return {matrix,columns:selectedColumns,total,byColumn,others:total-byColumn.reduce((a,b)=>a+b,0)};
  },[rows,rowDim,colDim,measure,onlyTop,hiddenColumns]);
  const openPivot=(label:string,predicate:(r:ClientManagementTicket)=>boolean)=>
    onInspect?.("Multidimensional — "+label,rows.filter(r=>predicate(r)&&(measure==="tickets"||measured(r,measure)>0)));
  return <Stack spacing={2}>
    <Box sx={panelSx}>
      <Typography variant="h6" sx={{fontWeight:750}}>Análise multidimensional</Typography>
      <Typography variant="body2" color="text.secondary" sx={{mb:2}}>
        Cruze livremente duas dimensões da carteira. Os totais respeitam o cliente e o período selecionados.
      </Typography>
      <Stack direction="row" sx={{gap:1.5,flexWrap:"wrap"}}>
        <FormControl size="small" sx={{minWidth:205}}><InputLabel>Linhas</InputLabel><Select label="Linhas" value={rowDim}
          onChange={e=>{const value=e.target.value as Dimension;setRowDim(value);if(value===colDim)setColDim(dims.find(x=>x.key!==value)!.key);}}>
          {dims.map(x=><MenuItem key={x.key} value={x.key}>{x.label}</MenuItem>)}
        </Select></FormControl>
        <FormControl size="small" sx={{minWidth:205}}><InputLabel>Colunas</InputLabel><Select label="Colunas" value={colDim}
          onChange={e=>{const value=e.target.value as Dimension;setColDim(value);if(value===rowDim)setRowDim(dims.find(x=>x.key!==value)!.key);}}>
          {dims.map(x=><MenuItem key={x.key} value={x.key}>{x.label}</MenuItem>)}
        </Select></FormControl>
        <FormControl size="small" sx={{minWidth:205}}><InputLabel>Indicador</InputLabel><Select label="Indicador" value={measure} onChange={e=>setMeasure(e.target.value as Measure)}>
          {measures.map(x=><MenuItem key={x.key} value={x.key}>{x.label}</MenuItem>)}
        </Select></FormControl>
        <FormControl size="small" sx={{minWidth:150}}><InputLabel>Mostrar linhas</InputLabel><Select label="Mostrar linhas" value={onlyTop} onChange={e=>setOnlyTop(e.target.value)}>
          <MenuItem value="10">Top 10</MenuItem><MenuItem value="20">Top 20</MenuItem><MenuItem value="all">Todas</MenuItem>
        </Select></FormControl>
      </Stack>
      <Stack direction="row" sx={{alignItems:"center",gap:.7,flexWrap:"wrap",mt:1}}>
        <Button size="small" onClick={()=>setHiddenColumns([])} sx={{textTransform:"none"}}>Selecionar todos</Button>
        <Button size="small" onClick={()=>setHiddenColumns([...choices])} sx={{textTransform:"none"}}>Desmarcar todos</Button>
        {choices.map(name=><FormControlLabel key={name} sx={{m:0,mr:1}}
          control={<Checkbox size="small" checked={!hiddenColumns.includes(name)}
            onChange={()=>setHiddenColumns(v=>v.includes(name)?v.filter(x=>x!==name):[...v,name])}/>}
          label={<Typography variant="caption">{name}</Typography>}
        />)}
      </Stack>
    </Box>
    <Box sx={panelSx}>
      <Stack direction="row" sx={{gap:1,flexWrap:"wrap",mb:1}}>
        <Chip color="primary" variant="outlined" label={`Linhas: ${dims.find(x=>x.key===rowDim)?.label}`}/>
        <Chip variant="outlined" label={`Colunas: ${dims.find(x=>x.key===colDim)?.label}`}/>
        <Chip color="success" variant="outlined" label={`Total geral: ${number(aggregate.total)}`}/>
      </Stack>
      <TableContainer sx={{maxHeight:530}}><Table stickyHeader size="small" sx={{minWidth:740}}>
        <TableHead><TableRow><TableCell sx={{fontWeight:800,position:"sticky",left:0,zIndex:4,backgroundColor:"background.paper",minWidth:210}}>
          {dims.find(x=>x.key===rowDim)?.label}</TableCell>
          {aggregate.columns.map(x=><TableCell key={x} align="right" sx={{fontWeight:800,minWidth:100,whiteSpace:"normal",maxWidth:180}}>{x}</TableCell>)}
          <TableCell align="right" sx={{fontWeight:800}}>Outros</TableCell><TableCell align="right" sx={{fontWeight:800}}>Total</TableCell>
        </TableRow></TableHead>
        <TableBody>{aggregate.matrix.map((x,i)=><TableRow key={x.name} hover sx={{backgroundColor:i%2?"action.hover":"transparent"}}>
          <TableCell onClick={()=>openPivot(x.name,r=>dimensionOf(r,rowDim)===x.name)} sx={{fontWeight:650,position:"sticky",left:0,backgroundColor:"background.paper",zIndex:1,maxWidth:250,cursor:"pointer","&:hover":{textDecoration:"underline"}}}>
            {x.name}</TableCell>
          {x.values.map((v,k)=><TableCell key={aggregate.columns[k]} align="right" onClick={()=>openPivot(x.name+" × "+aggregate.columns[k],r=>dimensionOf(r,rowDim)===x.name&&dimensionOf(r,colDim)===aggregate.columns[k])} sx={{fontVariantNumeric:"tabular-nums",cursor:"pointer",
            backgroundColor:v>0?"rgba(25,115,80,.07)":undefined}}>{v?number(v):"—"}</TableCell>)}
          <TableCell align="right" onClick={()=>openPivot(x.name+" × Outros",r=>dimensionOf(r,rowDim)===x.name&&!aggregate.columns.includes(dimensionOf(r,colDim)))} sx={{cursor:"pointer"}}>{number(x.others)}</TableCell><TableCell align="right" sx={{fontWeight:800,cursor:"pointer"}} onClick={()=>openPivot(x.name,r=>dimensionOf(r,rowDim)===x.name)}>{number(x.total)}</TableCell>
        </TableRow>)}
        <TableRow sx={{backgroundColor:"action.hover"}}>
          <TableCell sx={{fontWeight:850,position:"sticky",left:0,backgroundColor:"background.paper"}}>Total geral</TableCell>
          {aggregate.byColumn.map((v,i)=><TableCell key={aggregate.columns[i]} align="right" onClick={()=>openPivot(aggregate.columns[i],r=>dimensionOf(r,colDim)===aggregate.columns[i])} sx={{fontWeight:850,cursor:"pointer"}}>{number(v)}</TableCell>)}
          <TableCell align="right" onClick={()=>openPivot("Outros",r=>!aggregate.columns.includes(dimensionOf(r,colDim)))} sx={{fontWeight:850,cursor:"pointer"}}>{number(aggregate.others)}</TableCell>
          <TableCell align="right" onClick={()=>openPivot("Total geral",()=>true)} sx={{fontWeight:850,cursor:"pointer"}}>{number(aggregate.total)}</TableCell>
        </TableRow>
        </TableBody>
      </Table></TableContainer>
      <Typography variant="caption" color="text.secondary" sx={{display:"block",mt:1}}>
        Se houver mais de dez valores de coluna, os demais aparecem em “Outros”. O total geral inclui todas as linhas, mesmo que apenas o Top 10/20 seja exibido.
      </Typography>
    </Box>
  </Stack>;
}

import { useFilters } from "../context/FiltersContext";
import { coordinationPresetRange, validOperationalRange } from "../utils/coordinationPeriod";
import { KpiGrid } from "../components/KpiGrid";
import { subscribeTicketSnapshotRefresh } from "../services/ticketSnapshot";
import { Alert, Autocomplete, Box, Button, Card, CardContent, Chip, FormControl, InputLabel, MenuItem, Select, Stack, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "../components/PageHeader";
import { ContentState } from "../components/ContentState";
import { KpiCard } from "../components/KpiCard";
import { api, getApiErrorMessage } from "../services/api";
import { aliareColors } from "../theme/theme";
import { useNavigate } from "react-router-dom";

type Data = {
  periodMonths: number; period?: { start: string; end: string }; total: number; specific: number; generic: number; withoutService: number; suspected: number; classificationRate: number; catalogSize: number; officialCatalogSize: number; simerCatalogSize: number;
  trend: Array<{ month: string; total: number; specific: number; generic: number; withoutService: number; suspected: number }>;
  ranking: Array<{ service: string; count: number }>;
  modules: Array<{ module: string; count: number }>;
  samples: Array<{ movideskId: number; subject: string; client: string | null; owner: string | null; currentService: string; suggestedService: string | null; confidence: string | null; evidence: string[]; createdDate: string }>;
  comparison: { previousTotal: number; volumeDelta: number; previousClassificationRate: number; classificationDelta: number };
  causes: Array<{ cause: string; count: number }>;
  categories: Array<{ category: string; count: number }>;
  categoryServices: Array<{ category: string; service: string; label: string; count: number }>;
  filters: { clients: string[]; analysts: string[] };
};

export function Services() {
  const theme = useTheme(); const navigate = useNavigate();
  const compactCharts = useMediaQuery(theme.breakpoints.down("sm"));
  const formatAxisLabel = (value: string) => {
    const limit = compactCharts ? 15 : 34;
    return value.length > limit ? value.slice(0, limit - 1) + "…" : value;
  };
  const [data,setData]=useState<Data|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
  const [client,setClient]=useState(""); const [analyst,setAnalyst]=useState("");
  const [periodPreset,setPeriodPreset]=useState("thisMonth");
  const [customStart,setCustomStart]=useState("");
  const [customEnd,setCustomEnd]=useState("");
  const { today } = useFilters();
  const invalidPeriod = periodPreset === "custom" && !validOperationalRange({ startDate: customStart, endDate: customEnd }, today);
  const periodParams=useCallback(()=>{
    if (periodPreset === "thisMonth" || periodPreset === "lastMonth") {
      return coordinationPresetRange(periodPreset === "thisMonth" ? "month" : "lastMonth", new Date(today + "T12:00:00-03:00"));
    }
    if(periodPreset==="custom") return {startDate:customStart||undefined,endDate:customEnd||undefined};
    return {months:Number(periodPreset.replace("m",""))||6};
  },[periodPreset,customStart,customEnd,today]);
  const requestKey = JSON.stringify([client, analyst, periodParams(), today]);
  const [loadedKey, setLoadedKey] = useState("");
  const current = data && loadedKey === requestKey;
  const requestRef=useRef<AbortController|null>(null);
  const load = useCallback(async () => {
    requestRef.current?.abort();
    if (invalidPeriod) {
      setLoading(false);
      setError("");
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      setLoading(true);
      setError("");
      const response = await api.get<Data>("/coordination/services", {
        params: { client: client || undefined, analyst: analyst || undefined, ...periodParams() },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setData(response.data);
        setLoadedKey(requestKey);
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(getApiErrorMessage(e, "Não foi possível consultar os serviços."));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [client, analyst, periodParams, invalidPeriod, requestKey]);
  useEffect(()=>{const timer=window.setTimeout(()=>{void load()},180);return()=>{window.clearTimeout(timer);requestRef.current?.abort()}},[load]);
  useEffect(()=>subscribeTicketSnapshotRefresh(()=>{void load()}),[load]);
  const tooltip={borderRadius:12,border:`1px solid ${theme.palette.divider}`,background:theme.palette.background.paper,color:theme.palette.text.primary,boxShadow:theme.palette.mode==="dark"?"0 14px 34px rgba(0,0,0,.28)":"0 12px 28px rgba(15,23,42,.10)"};
  const chartColors=[aliareColors.info,aliareColors.green,aliareColors.warning,aliareColors.purple,"#ef6c57","#22b8cf"];
  const openService=(service:string)=>navigate(`/tickets?service=${encodeURIComponent(service)}`);
  return <Box sx={{pb:4}}>
    <PageHeader eyebrow="Inteligência operacional" title="Serviços SIMER" description="Análise histórica da classificação de Serviços no Movidesk, demanda por módulo e oportunidades de melhoria na qualidade dos atendimentos." meta={current && !invalidPeriod ?`${data.total} atendimento(s) · ${periodPreset==="thisMonth"?"este mês":periodPreset==="lastMonth"?"mês passado":periodPreset==="custom"?"período personalizado":`últimos ${data.periodMonths} meses`} · ${data.simerCatalogSize} serviços SIMER observados/enriquecidos`:undefined}/>
    <Card variant="outlined" sx={{mt:2}}><CardContent><Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",sm:"repeat(2,minmax(0,1fr))",xl:"repeat(4,minmax(0,1fr))"},gap:1.2}}>
      <Autocomplete size="small" options={data?.filters.clients??[]} value={client||null} onChange={(_,v)=>setClient(v??"")} renderInput={(p)=><TextField {...p} label="Cliente"/>}/>
      <Autocomplete size="small" options={data?.filters.analysts??[]} value={analyst||null} onChange={(_,v)=>setAnalyst(v??"")} renderInput={(p)=><TextField {...p} label="Analista"/>}/>
      <FormControl size="small"><InputLabel id="services-select-1-label">Período</InputLabel><Select labelId="services-select-1-label" inputProps={{ id: "services-select-1", "aria-labelledby": "services-select-1-label" }} label="Período" value={periodPreset} onChange={(e)=>setPeriodPreset(String(e.target.value))}><MenuItem value="thisMonth">Este mês</MenuItem><MenuItem value="lastMonth">Mês passado</MenuItem><MenuItem value="3m">3 meses</MenuItem><MenuItem value="6m">6 meses</MenuItem><MenuItem value="9m">9 meses</MenuItem><MenuItem value="12m">12 meses</MenuItem><MenuItem value="24m">24 meses</MenuItem><MenuItem value="custom">Personalizado</MenuItem></Select></FormControl>
      <Button disabled={!client&&!analyst&&periodPreset==="thisMonth"&&!customStart&&!customEnd} onClick={()=>{setClient("");setAnalyst("");setPeriodPreset("thisMonth");setCustomStart("");setCustomEnd("");}}>Limpar</Button>
      {periodPreset==="custom"&&<><TextField size="small" type="date" label="Data inicial" value={customStart} onChange={(e)=>setCustomStart(e.target.value)} slotProps={{inputLabel:{shrink:true},htmlInput:{max:today}}}/><TextField size="small" type="date" label="Data final" value={customEnd} onChange={(e)=>setCustomEnd(e.target.value)} slotProps={{inputLabel:{shrink:true},htmlInput:{max:today}}}/></>}
    </Box></CardContent></Card>
    {current && !invalidPeriod && error && <Alert severity="warning" sx={{mt:2}} action={<Button onClick={() => void load()}>Tentar novamente</Button>}>
      {error} Exibindo a última consulta deste período.
    </Alert>}
    {invalidPeriod ? <Alert severity="warning" sx={{mt:2}}>Informe datas válidas em ordem, até hoje.</Alert>
      : error && !current ? <ContentState kind="error" title="Serviços SIMER" description={error} onRetry={() => void load()} />
      : !current ? <ContentState kind="loading" title="Carregando serviços" minHeight={360} />
      : <Stack spacing={2} sx={{mt:2}}>
      {loading && <Typography role="status" variant="caption">Atualizando serviços…</Typography>}
      <KpiGrid>
        <KpiCard title="Classificação específica" value={data.total ? `${data.classificationRate}%` : "—"} subtitle={`${data.specific} atendimento(s)`} info="Percentual de tickets com Serviço específico no período." accent={aliareColors.green}/>
        <KpiCard title="SIMER genérico" value={data.generic} subtitle="Requer revisão" info="Classificações somente em níveis genéricos do SIMER." onClick={()=>navigate("/qualidade-dados?issue=genericSimerService")} accent={aliareColors.warning}/>
        <KpiCard title="Sem serviço" value={data.withoutService} subtitle="Requer classificação" info="Tickets sem Serviço identificado." onClick={()=>navigate("/qualidade-dados?issue=withoutService")} accent={aliareColors.error}/>
        <KpiCard title="Possível incorreto" value={data.suspected} subtitle="Validação assistiva" info="Divergências com sugestão de confiança suficiente." onClick={()=>navigate("/qualidade-dados?issue=suspectedServiceMismatch")} accent={aliareColors.info}/>
        <KpiCard title="Atendimentos analisados" value={data.total} subtitle={`${data.comparison.volumeDelta >= 0 ? "+" : ""}${data.comparison.volumeDelta}% vs. período anterior`} info={`Período anterior: ${data.comparison.previousTotal} atendimento(s).`} accent={aliareColors.info}/>
        <KpiCard title="Serviços enriquecidos" value={data.simerCatalogSize} subtitle={`${data.officialCatalogSize} registro(s) sincronizado(s) no recorte`} info={`Metadados Movidesk sincronizados apenas para Serviços observados na carteira. Não representa o catálogo global do Movidesk. Base combinada usada na análise: ${data.catalogSize}.`} accent={aliareColors.purple}/>
      </KpiGrid>
      <Card variant="outlined"><CardContent><Stack direction={{xs:"column",md:"row"}} spacing={1.5} sx={{alignItems:{md:"center"},justifyContent:"space-between"}}><Box><Typography variant="h6" sx={{fontWeight:850}}>Comparação com o período anterior</Typography><Typography variant="body2" color="text.secondary">Compara o período selecionado com a janela imediatamente anterior de mesma duração, usando o mesmo filtro de cliente e analista.</Typography></Box><Stack direction="row" spacing={1} sx={{flexWrap:"wrap"}}><Chip label={`Volume ${data.comparison.volumeDelta >= 0 ? "+" : ""}${data.comparison.volumeDelta}%`} color={data.comparison.volumeDelta > 0 ? "warning" : "success"} variant="outlined"/><Chip label={`Qualidade ${data.comparison.classificationDelta >= 0 ? "+" : ""}${data.comparison.classificationDelta} p.p.`} color={data.comparison.classificationDelta >= 0 ? "success" : "warning"} variant="outlined"/><Chip label={`Anterior: ${data.comparison.previousClassificationRate}% específicos`} variant="outlined"/></Stack></Stack></CardContent></Card>
      <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",xl:"minmax(0,1.25fr) minmax(0,.75fr)"},gap:2}}>
        <Card variant="outlined"><CardContent><Typography variant="h6" sx={{fontWeight:850}}>Evolução mensal da classificação</Typography><Typography variant="body2" color="text.secondary">Acompanhe a evolução do uso de Serviços específicos e das pendências.</Typography><Box sx={{height:320,mt:2}}><ResponsiveContainer width="100%" height="100%"><LineChart data={data.trend}><CartesianGrid stroke={theme.palette.divider} strokeDasharray="4 4" vertical={false}/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis allowDecimals={false}/><ChartTooltip contentStyle={tooltip}/><Line type="linear" dataKey="specific" name="Específico" stroke={aliareColors.green} strokeWidth={2}/><Line type="linear" dataKey="generic" name="Genérico" stroke={aliareColors.warning} strokeWidth={2}/><Line type="linear" dataKey="suspected" name="Possível incorreto" stroke={aliareColors.info} strokeWidth={2}/></LineChart></ResponsiveContainer></Box></CardContent></Card>
        <Card variant="outlined"><CardContent><Typography variant="h6" sx={{fontWeight:850}}>Demanda por módulo</Typography><Typography variant="body2" color="text.secondary">Módulos com maior volume no recorte · clique em uma barra para investigar os tickets.</Typography><Box sx={{height:320,mt:2}}><ResponsiveContainer width="100%" height="100%"><BarChart data={data.modules.slice(0,8)} layout="vertical" margin={{left:compactCharts ? 2 : 12, right: 10}}><CartesianGrid stroke={theme.palette.divider} strokeDasharray="4 4" horizontal={false}/><XAxis type="number" allowDecimals={false}/><YAxis type="category" dataKey="module" width={compactCharts ? 96 : 135} tickFormatter={formatAxisLabel} tick={{fontSize:10}}/><ChartTooltip contentStyle={tooltip}/><Bar dataKey="count" name="Atendimentos" radius={[0,6,6,0]} cursor="pointer" onClick={(_,index)=>{const item=data.modules.slice(0,8)[index];if(item?.module)openService(item.module)}}>{data.modules.slice(0,8).map((item,index)=><Cell key={item.module} fill={chartColors[index%chartColors.length]}/>)}</Bar></BarChart></ResponsiveContainer></Box></CardContent></Card>
      </Box>
      <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",lg:"repeat(2,1fr)"},gap:2}}>
        <Card variant="outlined"><CardContent><Typography variant="h6" sx={{fontWeight:850}}>Principais causas</Typography><Typography variant="body2" color="text.secondary">Causas mais recorrentes no recorte selecionado.</Typography><Stack spacing={.75} sx={{mt:1.5}}>{data.causes.slice(0,8).map((item,index)=><Stack key={`${item.cause}-${index}`} direction="row" spacing={1} sx={{alignItems:"center",p:.8,borderBottom:"1px solid",borderColor:"divider"}}><Chip size="small" label={index+1}/><Typography variant="body2" sx={{flex:1}}>{item.cause}</Typography><Chip size="small" variant="outlined" label={item.count}/></Stack>)}</Stack></CardContent></Card>
        <Card variant="outlined"><CardContent><Typography variant="h6" sx={{fontWeight:850}}>Principais categorias</Typography><Typography variant="body2" color="text.secondary">Categorias que concentram os atendimentos associados aos Serviços.</Typography><Stack spacing={.75} sx={{mt:1.5}}>{data.categories.slice(0,8).map((item,index)=><Stack key={item.category} direction="row" spacing={1} sx={{alignItems:"center",p:.8,borderBottom:"1px solid",borderColor:"divider"}}><Chip size="small" label={index+1}/><Typography variant="body2" sx={{flex:1}}>{item.category}</Typography><Chip size="small" variant="outlined" label={item.count}/></Stack>)}</Stack></CardContent></Card>
      </Box>
      <Card variant="outlined"><CardContent><Typography variant="h6" sx={{fontWeight:850}}>Demanda por categoria × serviço</Typography><Typography variant="body2" color="text.secondary">Cruzamento real entre Categoria e Serviço N2 no período · clique em uma barra para abrir os tickets do Serviço.</Typography><Box sx={{height:380,mt:2}}><ResponsiveContainer width="100%" height="100%"><BarChart data={data.categoryServices.slice(0,15)} layout="vertical" margin={{left:compactCharts ? 2 : 18,right:compactCharts ? 10 : 18}}><CartesianGrid stroke={theme.palette.divider} strokeDasharray="4 4" horizontal={false}/><XAxis type="number" allowDecimals={false}/><YAxis type="category" dataKey="label" width={compactCharts ? 96 : 230} tickFormatter={formatAxisLabel} tick={{fontSize:10}}/><ChartTooltip contentStyle={tooltip} formatter={(value,name,props:any)=>[value,`${props.payload.category} · ${name}`]}/><Bar dataKey="count" name="Atendimentos" radius={[0,7,7,0]} cursor="pointer" onClick={(_,index)=>{const item=data.categoryServices.slice(0,15)[index];if(item?.service)openService(item.service)}}>{data.categoryServices.slice(0,15).map((item,index)=><Cell key={`${item.category}-${item.service}-${index}`} fill={chartColors[index%chartColors.length]}/>)}</Bar></BarChart></ResponsiveContainer></Box></CardContent></Card>
      <Card variant="outlined"><CardContent><Typography variant="h6" sx={{fontWeight:850}}>Serviços mais demandados</Typography><Typography variant="body2" color="text.secondary">Ranking das rotinas mais utilizadas no período selecionado.</Typography><Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",md:"repeat(2,1fr)"},gap:.75,mt:1.5}}>{data.ranking.map((item,index)=><Stack key={`${item.service}-${index}`} direction="row" spacing={1} sx={{alignItems:"center",p:1,border:"1px solid",borderColor:"divider",borderRadius:1.5}}><Chip size="small" label={index+1}/><Typography variant="body2" sx={{flex:1}} noWrap title={item.service}>{item.service.split("»").at(-1)?.trim()??item.service}</Typography><Chip size="small" variant="outlined" label={item.count}/></Stack>)}</Box></CardContent></Card>
      <Card variant="outlined"><CardContent><Stack direction={{xs:"column",sm:"row"}} spacing={1} sx={{justifyContent:"space-between",alignItems:{sm:"center"}}}><Box><Typography variant="h6" sx={{fontWeight:850}}>Fila de revisão</Typography><Typography variant="body2" color="text.secondary">Amostra de tickets sem Serviço, genéricos ou com possível divergência.</Typography></Box><Button onClick={()=>navigate("/qualidade-dados?issue=suspectedServiceMismatch")}>Abrir Qualidade dos Dados</Button></Stack><Stack spacing={1} sx={{mt:1.5}}>{data.samples.map((item)=><Button key={item.movideskId} onClick={()=>navigate(`/tickets?movidesk=${item.movideskId}`)} sx={{justifyContent:"flex-start",textTransform:"none",textAlign:"left",border:"1px solid",borderColor:"divider",p:1.2}}><Box sx={{minWidth:0}}><Typography sx={{fontWeight:800}}>#{item.movideskId} · {item.subject}</Typography><Typography variant="caption" color="text.secondary">{[item.client,item.owner,item.currentService].filter(Boolean).join(" · ")}</Typography>{item.suggestedService&&<Typography variant="caption" color="primary.main" sx={{display:"block"}}>Sugestão: {item.suggestedService} · {item.confidence}{item.evidence.length?` · ${item.evidence.join(", ")}`:""}</Typography>}</Box></Button>)}</Stack></CardContent></Card>
    </Stack>}
  </Box>
}

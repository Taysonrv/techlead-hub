import { HubCardHeader } from "../components/HubCardHeader";
import { GuidedInvestigation } from "../components/GuidedInvestigation";
import { ContentState } from "../components/ContentState";
import { DetailDrawer } from "../components/DetailDrawer";
import { TicketInvestigationPanel, type TicketInvestigationData } from "../components/TicketInvestigationPanel";
import { useEffect,useMemo,useState } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, Divider, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { AnalyticsOutlined, PictureAsPdfOutlined, SearchOutlined } from "@mui/icons-material";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bar,BarChart,CartesianGrid,Cell,Pie,PieChart,ResponsiveContainer,Tooltip as ChartTooltip,XAxis,YAxis } from "recharts";
import { api, getApiErrorMessage } from "../services/api"; import { PageHeader } from "../components/PageHeader"; import { SectionInfo } from "../components/SectionInfo";
type Item={id:string;type:string;title:string;subtitle:string;path:string};
type TopicData={query:string;terms:string[];context?:{original:string;concepts:string[];phrases:string[];interpretation:string;strategy:string};summary:{tickets:number;workItems:number;knownProblems:number;evidence:number;rules:number;clients:number;strongRecurrence:number};tickets:Array<{movideskId:number;subject:string;client?:string|null;status:string;score:number;matchedTerms:string[];deliveredVersion?:string|null;registeredVersion?:string|null}>;workItems:Array<{id:number;title:string;workItemType:string;state:string;client?:string|null;score:number;matchedTerms:string[];deliveredVersion?:string|null;registeredVersion?:string|null}>;knownProblems:Array<{id:number;title:string;symptom:string;solution:string;status:string;severity:string;score:number;matchedTerms:string[];workaround?:string|null;technicalSolution?:string|null;version?:string|null}>;evidence:Array<{id:number;title:string;path?:string;mapName?:string;score:number;kind:string}>;ruleItems:Array<{id?:number;name?:string;nodeText?:string;path?:string}>;topVersions:Array<{version:string;total:number}>;signals:string[]};
type InvestigationReportInput={
 query:string;
 topicData:TopicData|null;
 data:TicketInvestigationData|null;
 items:Item[];
 source?:string|null;
 origin?:string|null;
 sourceClient?:string|null;
 sourceTrend?:string|null;
 sourcePattern?:string|null;
 sourceConfidence?:string|null;
 clientScope:"all"|"predominant"|"others";
 comparison:{predominantTickets:number;otherTickets:number;otherClients:number}|null;
};

function reportEscape(value:unknown){
 return String(value??"—")
  .replace(/&/g,"&amp;")
  .replace(/</g,"&lt;")
  .replace(/>/g,"&gt;")
  .replace(/"/g,"&quot;")
  .replace(/'/g,"&#039;");
}

function reportScalar(value:unknown):string{
 if(value===null||value===undefined||value==="") return "—";
 if(typeof value==="boolean") return value?"Sim":"Não";
 if(typeof value==="number") return String(value);
 if(typeof value==="string") return value;
 if(Array.isArray(value)) return value.map(reportScalar).join(" · ");
 try{return JSON.stringify(value)}catch{return String(value)}
}

const reportLabels:Record<string,string>={
 movideskId:"Atendimento",
 subject:"Assunto",
 client:"Cliente",
 status:"Status",
 score:"Score",
 matchedTerms:"Termos correlacionados",
 deliveredVersion:"Versão entregue",
 registeredVersion:"Versão registrada",
 id:"ID",
 title:"Título",
 workItemType:"Tipo",
 state:"Status Azure",
 severity:"Severidade",
 symptom:"Sintoma",
 solution:"Solução",
 workaround:"Solução de contorno",
 technicalSolution:"Solução técnica",
 version:"Versão",
 kind:"Tipo de evidência",
 mapName:"Mapa",
 path:"Caminho",
 total:"Quantidade",
 name:"Nome",
 nodeText:"Regra",
 date:"Data",
 source:"Fonte",
 reasons:"Motivos",
 signals:"Sinais",
 explanation:"Explicação",
 key:"Chave",
 label:"Indicador",
 value:"Valor",
 detail:"Detalhe",
 query:"Consulta",
 terms:"Termos",
 original:"Texto original",
 concepts:"Conceitos",
 phrases:"Frases",
 interpretation:"Interpretação",
 strategy:"Estratégia",
 tickets:"Tickets",
 workItems:"Itens Azure",
 knownProblems:"Problemas conhecidos",
 evidence:"Evidências",
 rules:"Regras",
 clients:"Clientes",
 strongRecurrence:"Recorrências fortes",
 similarCases:"Casos semelhantes",
 relatedWorkItems:"Itens Azure relacionados",
 technicalEvidence:"Evidências técnicas",
 service:"Serviço",
 quality:"Qualidade",
 checks:"Validações",
 owner:"Responsável",
 category:"Categoria",
 cause:"Causa",
 urgency:"Urgência",
 createdDate:"Abertura",
 linkedTicketIds:"Atendimentos vinculados",
 processName:"Processo",
 folderPath:"Caminho da regra",
};

const reportDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function reportLabel(key:string){
 return reportLabels[key]??key.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,value=>value.toUpperCase());
}

function reportTable(rows:Array<Record<string,unknown>>,preferred?:string[]){
 if(!rows.length) return '<p class="empty">Nenhum registro.</p>';
 const discovered=[...new Set(rows.flatMap(row=>Object.keys(row)))];
 const columns=preferred?.length ? preferred.filter(key=>discovered.includes(key)) : discovered;
 return `<div class="table-wrap"><table><thead><tr>${columns.map(key=>`<th>${reportEscape(reportLabel(key))}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${columns.map(key=>`<td>${reportEscape(reportScalar(row[key]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function reportObject(title:string,value:unknown){
 if(value===null||value===undefined) return "";
 if(Array.isArray(value)){
  const rows=value.filter(item=>item&&typeof item==="object"&&!Array.isArray(item)) as Array<Record<string,unknown>>;
  if(rows.length===value.length) return `<section><h2>${reportEscape(title)}</h2>${reportTable(rows)}</section>`;
  return `<section><h2>${reportEscape(title)}</h2><div class="text-block">${reportEscape(reportScalar(value))}</div></section>`;
 }
 if(typeof value==="object"){
  const entries=Object.entries(value as Record<string,unknown>);
  return `<section><h2>${reportEscape(title)}</h2><div class="kv">${entries.map(([key,item])=>`<div><span>${reportEscape(reportLabel(key))}</span><strong>${reportEscape(reportScalar(item))}</strong></div>`).join("")}</div></section>`;
 }
 return `<section><h2>${reportEscape(title)}</h2><div class="text-block">${reportEscape(reportScalar(value))}</div></section>`;
}

function buildInvestigationReportHtml(input:InvestigationReportInput){
 const generatedAt=reportDate.format(new Date());
 const subject=input.topicData?.query??(input.data?`#${input.data.ticket.movideskId} · ${input.data.ticket.subject}`:input.query);
 const sections:string[]=[];

 if(input.source==="leadership"){
  sections.push(reportObject("Origem da investigação",{
   origem:input.origin??"leadership",
   clientePredominante:input.sourceClient??null,
   tendencia:input.sourceTrend??null,
   padrao:input.sourcePattern??null,
   confianca:input.sourceConfidence??null,
   recorte:input.clientScope,
   comparacao:input.comparison,
  }));
 }

 if(input.topicData){
  const topic=input.topicData;
  sections.push(reportObject("Contexto interpretado",topic.context??{query:topic.query,terms:topic.terms}));
  sections.push(reportObject("Termos da investigação",topic.terms));
  sections.push(reportObject("Resumo da investigação",topic.summary));
  sections.push(reportObject("Leitura investigativa",topic.signals));
  sections.push(`<section><h2>Tickets correlacionados</h2>${reportTable(topic.tickets as unknown as Array<Record<string,unknown>>,["movideskId","subject","client","status","score","matchedTerms","registeredVersion","deliveredVersion"])}</section>`);
  sections.push(`<section><h2>Desenvolvimento relacionado · Azure DevOps</h2>${reportTable(topic.workItems as unknown as Array<Record<string,unknown>>,["id","title","workItemType","state","client","score","matchedTerms","registeredVersion","deliveredVersion"])}</section>`);
  sections.push(`<section><h2>Soluções e Problemas Conhecidos</h2>${reportTable(topic.knownProblems as unknown as Array<Record<string,unknown>>,["id","title","status","severity","score","symptom","solution","workaround","technicalSolution","version","matchedTerms"])}</section>`);
  sections.push(`<section><h2>Evidências técnicas</h2>${reportTable(topic.evidence as unknown as Array<Record<string,unknown>>,["id","title","kind","score","mapName","path"])}</section>`);
  sections.push(`<section><h2>Regras do Sistema relacionadas</h2>${reportTable(topic.ruleItems as unknown as Array<Record<string,unknown>>,["id","name","nodeText","path"])}</section>`);
  sections.push(`<section><h2>Versões mais relacionadas</h2>${reportTable(topic.topVersions as unknown as Array<Record<string,unknown>>,["version","total"])}</section>`);
 }

 if(input.data){
  const data=input.data;
  const { ticket, summary, intelligence } = data;
  sections.push(reportObject("Contexto do atendimento", {
   client: ticket.client, owner: ticket.owner, createdDate: reportDate.format(new Date(ticket.createdDate)), status: ticket.status,
   urgency: ticket.urgency, service: summary.service, category: ticket.category, cause: ticket.cause,
   registeredVersion: ticket.registeredVersion, deliveredVersion: ticket.deliveredVersion,
  }));
  sections.push(`<section><h2>Roteiro de investigação</h2>${reportTable(data.diagnosticPlan,["title","detail"])}</section>`);
  if (data.similar.length) {
   sections.push(`<section><h2>Casos semelhantes</h2>${reportTable(data.similar,["movideskId","subject","client","status","matchedTerms","reasons"])}</section>`);
  }
  if (intelligence.signals.length) {
   sections.push(`<section><h2>Sinais de recorrência</h2>${reportTable(intelligence.signals,["title","detail"])}</section>`);
  }
  for (const direct of [true, false]) {
   const tasks = data.workItems.filter(item => item.direct === direct);
   if (!tasks.length) continue;
   sections.push(`<section><h2>${direct ? "Tarefas deste atendimento" : "Tarefas dos casos semelhantes"}</h2>${reportTable(tasks,["id","title","state","linkedTicketIds","registeredVersion","deliveredVersion"])}</section>`);
  }
  const timeline = data.timeline.map(event => ({ ...event, date: reportDate.format(new Date(event.date)) }));
  sections.push(`<section><h2>Linha do tempo do atendimento</h2>${reportTable(timeline,["date","title","source","version"])}</section>`);
  if (data.knownProblems.length) sections.push(`<section><h2>Problemas conhecidos vinculados</h2>${reportTable(data.knownProblems,["id","title","status","symptom","workaround","version"])}</section>`);
  if (data.knownProblemCandidate.eligible) sections.push(reportObject("Revisão como problema conhecido",data.knownProblemCandidate.rationale));
  if (data.evidence.length) sections.push(`<section><h2>Mapa SIMER</h2>${reportTable(data.evidence,["title","mapName","path","matchedTerms"])}</section>`);
  if (data.ruleItems.length) sections.push(`<section><h2>Regras do Sistema</h2>${reportTable(data.ruleItems,["name","processName","folderPath"])}</section>`);
  if (data.referencesUnavailable.length) sections.push(reportObject("Fontes indisponíveis",data.referencesUnavailable));
 }

 if(input.items.length){
  sections.push(`<section><h2>Resultados complementares da busca global</h2>${reportTable(input.items as unknown as Array<Record<string,unknown>>,["type","id","title","subtitle","path"])}</section>`);
 }

 return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<title>Relatório de Investigação · ${reportEscape(subject)}</title>
<style>
 @page{size:A4 landscape;margin:10mm}
 *{box-sizing:border-box}
 body{font-family:Arial,Helvetica,sans-serif;color:#172033;margin:0;background:#fff;font-size:11px;line-height:1.45}
 header{border-bottom:3px solid #18c77a;padding:0 0 14px;margin-bottom:16px}
 .eyebrow{font-size:10px;letter-spacing:.12em;font-weight:800;color:#0b8f60;text-transform:uppercase}
 h1{font-size:24px;line-height:1.15;margin:5px 0 5px}
 .subtitle{color:#586174;font-size:11px}
 .notice{margin-top:10px;padding:9px 11px;border:1px solid #d8e4df;border-radius:8px;background:#f5fbf8;color:#3e4b46}
 section{break-inside:avoid;margin:0 0 15px}
 h2{font-size:14px;margin:0 0 7px;padding-bottom:5px;border-bottom:1px solid #dfe4ea}
 .kv{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
 .kv>div{border:1px solid #dfe4ea;border-radius:7px;padding:7px;background:#fafbfc;overflow-wrap:anywhere}
 .kv span{display:block;color:#697386;font-size:9px;text-transform:uppercase;margin-bottom:2px}
 .kv strong{font-size:10px;font-weight:700}
 .text-block{white-space:pre-wrap;border:1px solid #dfe4ea;border-radius:7px;padding:8px;background:#fafbfc}
 .table-wrap{width:100%;overflow:visible}
 table{width:100%;border-collapse:collapse;table-layout:auto;font-size:8.5px}
 th{background:#172033;color:#fff;text-align:left;padding:5px;border:1px solid #2c3548;white-space:nowrap}
 td{padding:5px;border:1px solid #dfe4ea;vertical-align:top;overflow-wrap:anywhere;max-width:250px}
 tr:nth-child(even) td{background:#f8fafb}
 .empty{color:#697386;font-style:italic}
 footer{margin-top:16px;padding-top:9px;border-top:1px solid #dfe4ea;color:#697386;font-size:9px}
 @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact} a{color:inherit;text-decoration:none}}
</style>
</head>
<body>
<header>
 <div class="eyebrow">TechLead Hub · Central de Investigação</div>
 <h1>${reportEscape(subject)}</h1>
 <div class="subtitle">Relatório emitido em ${reportEscape(generatedAt)} · consulta: ${reportEscape(input.query)}</div>
 <div class="notice"><strong>Nota de interpretação:</strong> correlações, recorrências, scores e sinais apresentados neste documento apoiam a investigação técnica e não estabelecem causalidade automaticamente.</div>
</header>
${sections.join("")}
<footer>TechLead Hub · Relatório de investigação · Dados correspondentes ao resultado disponível no momento da emissão.</footer>
</body>
</html>`;
}


function ticketReference(value: string) {
  const result = /^(?:atendimento\s+)?#?\s*(\d+)$/i.exec(value);
  if (result) return result[1]!;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return /^\/ticket\/(?:edit\/)?(\d+)\/?$/i.exec(url.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}
export function Investigation() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const submitted = params.get("q")?.trim() ?? "";
  const [query, setQuery] = useState(submitted);
  const source = params.get("source");
  const origin = params.get("origin");
  const sourceClient = params.get("client");
  const sourceTrend = params.get("trend");
  const sourcePattern = params.get("pattern");
  const sourceConfidence = params.get("confidence");
  const [clientScope, setClientScope] = useState<"all" | "predominant" | "others">("all");
  const [items, setItems] = useState<Item[]>([]);
  const [comparison, setComparison] = useState<InvestigationReportInput["comparison"]>(null);
  const [data, setData] = useState<TicketInvestigationData | null>(null);
  const [topicData, setTopicData] = useState<TopicData | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [reportError, setReportError] = useState("");
  const [retry, setRetry] = useState(0);
  const [topicView, setTopicView] = useState<"all" | "tickets" | "azure" | "knowledge" | "technical">("all");
  const [detail, setDetail] = useState<{
    kind: "ticket" | "azure" | "generic"; title: string; subtitle?: string; path?: string; score?: number; meta?: string[];
  } | null>(null);

  useEffect(() => { setQuery(submitted); }, [submitted]);

  useEffect(() => {
    const request = new AbortController();
    const signal = request.signal;
    setData(null);
    setTopicData(null);
    setItems([]);
    setComparison(null);
    setSearchError("");
    setReportError("");
    setDetail(null);
    if (!submitted) {
      setLoading(false);
      return () => request.abort();
    }
    setLoading(true);
    const ticket = ticketReference(submitted);
    async function loadInvestigation() {
      try {
        if (ticket !== null) {
          const result = await api.get<TicketInvestigationData>("/global/investigate", { params: { q: ticket }, signal });
          if (!signal.aborted) setData(result.data);
          return;
        }
        const [topic, search] = await Promise.allSettled([
          api.get<TopicData>("/global/investigate-topic", { params: { q: submitted }, signal }),
          api.get<{ items: Item[]; comparison?: InvestigationReportInput["comparison"] }>("/global/search", {
            params: { q: submitted, client: sourceClient || undefined, clientScope: sourceClient ? clientScope : "all" }, signal,
          }),
        ]);
        if (signal.aborted) return;
        if (topic.status === "fulfilled") setTopicData(topic.value.data);
        if (search.status === "fulfilled") {
          setItems(search.value.data.items);
          setComparison(search.value.data.comparison ?? null);
        }
        if (topic.status === "rejected") {
          setSearchError(search.status === "fulfilled"
            ? "Os resultados básicos foram carregados. Tente novamente para completar a correlação técnica."
            : "Não foi possível consultar a investigação. Verifique a conexão com o backend e tente novamente.");
        }
      } catch (error) {
        if (!signal.aborted) setSearchError(getApiErrorMessage(error, "Não foi possível consultar o atendimento."));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void loadInvestigation();
    return () => request.abort();
  }, [submitted, sourceClient, clientScope, retry]);

  function submit(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    const next = ticketReference(trimmed) ?? trimmed;
    if (next === submitted) {
      setQuery(next);
      setRetry(value => value + 1);
    } else {
      setClientScope("all");
      setParams({ q: next });
    }
  }

  function emitReport() {
    setReportError("");
    if (!topicData && !data) return;
    const reportWindow = window.open("", "_blank");
    if (!reportWindow) {
      setReportError("Permita a abertura de pop-ups para visualizar o relatório.");
      return;
    }
    reportWindow.opener = null;
    const html = buildInvestigationReportHtml({
      query: submitted, topicData, data, items, source, origin, sourceClient, sourceTrend, sourcePattern, sourceConfidence, clientScope, comparison,
    });
    reportWindow.document.open();
    reportWindow.document.write(html);
    reportWindow.document.close();
    reportWindow.focus();
    window.setTimeout(() => reportWindow.print(), 300);
  }

  const grouped = useMemo(() => items.reduce<Record<string, Item[]>>((groups, item) => {
    (groups[item.type] ??= []).push(item);
    return groups;
  }, {}), [items]);

  return <Box sx={{ minWidth: 0 }}>
    <PageHeader eyebrow="INTELIGÊNCIA" title="Central de Investigação"
      description="Consulte um atendimento ou pesquise um assunto do SIMER." />
    {source === "leadership" && origin === "recurrence" && <Alert severity="info" sx={{ mb: 1.5 }}>
      Investigação iniciada pela Liderança Técnica{sourceClient ? ` · Cliente predominante ${sourceClient}` : ""}
    </Alert>}
    <Card variant="outlined" sx={{ mb: 1.75 }}>
      <CardContent sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Box component="form" onSubmit={event => { event.preventDefault(); submit(query); }} sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 1 }}>
          <TextField fullWidth size="small" label="Atendimento ou assunto" value={query}
            onChange={event => setQuery(event.target.value)} placeholder="Ex. 850980 ou boleto com baixa pendente"
            slotProps={{ htmlInput: { maxLength: 500 }, input: { startAdornment: <SearchOutlined sx={{ mr: 1, color: "text.secondary" }} /> } }} />
          <Button type="submit" variant="contained" disabled={!query.trim() || loading}>Investigar</Button>
        </Box>
        {source === "leadership" && sourceClient && ticketReference(submitted) === null && <TextField select size="small"
          label="Busca complementar" value={clientScope} sx={{ mt: 1.25, minWidth: 210 }}
          onChange={event => setClientScope(event.target.value as typeof clientScope)}>
          <MenuItem value="all">Todos os clientes</MenuItem><MenuItem value="predominant">Cliente predominante</MenuItem>
          <MenuItem value="others">Outros clientes</MenuItem>
        </TextField>}
      </CardContent>
    </Card>
    {loading && <ContentState kind="loading" title="Investigando" description="Consultando os registros sincronizados." />}
    {!loading && searchError && (items.length
      ? <Alert severity="warning" sx={{ mb: 2 }} action={<Button size="small" color="inherit" onClick={() => setRetry(value => value + 1)}>Tentar novamente</Button>}>{searchError}</Alert>
      : <ContentState kind="error" title="Investigação indisponível" description={searchError} onRetry={() => setRetry(value => value + 1)} />)}
    {reportError && <Alert severity="warning" sx={{ mb: 2 }}>{reportError}</Alert>}
    {!items.length && !data && !topicData && !loading && !searchError && <ContentState kind="empty"
      title={submitted ? `Nenhum resultado para “${submitted}”` : "Inicie uma investigação"}
      description="Informe o número ou cole o link do Movidesk. Para uma busca mais ampla, informe o assunto." />}
{topicData&&<Stack spacing={1.5} sx={{mb:2}}>
<Card variant="outlined" sx={{borderColor:"divider"}}><CardContent sx={{py:1.25,"&:last-child":{pb:1.25}}}><Stack direction={{xs:"column",md:"row"}} spacing={1} sx={{alignItems:{md:"center"},justifyContent:"space-between"}}><Stack direction="row" sx={{alignItems:"center"}}><Box><Typography sx={{fontWeight:850}}>Visualização da investigação</Typography><Typography variant="caption" color="text.secondary">Selecione quais evidências deseja analisar.</Typography></Box><SectionInfo title="Todos mostra o dossiê completo. Os demais modos reduzem a tela para Tickets, Desenvolvimento, Conhecimento ou evidências técnicas, sem executar uma nova busca."/></Stack><Stack direction={{xs:"column",sm:"row"}} spacing={1} sx={{width:{xs:"100%",md:"auto"}}}><TextField select size="small" label="Exibir" value={topicView} onChange={e=>setTopicView(e.target.value as typeof topicView)} sx={{minWidth:{xs:"100%",md:240}}}><MenuItem value="all">Visão completa</MenuItem><MenuItem value="tickets">Tickets correlacionados</MenuItem><MenuItem value="azure">Desenvolvimento relacionado</MenuItem><MenuItem value="knowledge">Problemas Conhecidos</MenuItem><MenuItem value="technical">Regra, evidência e versões</MenuItem></TextField><Button variant="outlined" startIcon={<PictureAsPdfOutlined/>} onClick={emitReport} sx={{whiteSpace:"nowrap"}}>Emitir relatório</Button></Stack></Stack></CardContent></Card>
<Card variant="outlined"><CardContent><Typography variant="overline" color="text.secondary">DOSSIÊ DO ASSUNTO</Typography><Typography variant="h5" sx={{fontWeight:900}}>{topicData.query}</Typography><Typography variant="body2" color="text.secondary" sx={{mt:.4}}>Correlação determinística pelas evidências disponíveis. Os resultados indicam relação textual/técnica e não estabelecem causa automaticamente.</Typography>{topicData.context&&<Box sx={{mt:1.2,p:1.2,border:"1px solid",borderColor:"divider",borderRadius:2,bgcolor:"action.hover"}}><Typography variant="caption" color="text.secondary" sx={{fontWeight:800}}>CONTEXTO INTERPRETADO</Typography><Typography variant="body2" sx={{mt:.35}}>{topicData.context.interpretation}</Typography><Stack direction="row" spacing={.6} useFlexGap sx={{flexWrap:"wrap",mt:.8}}>{topicData.context.concepts.map(term=><Chip key={term} size="small" variant="outlined" label={term}/>)}</Stack></Box>}<Stack direction="row" spacing={.7} useFlexGap sx={{flexWrap:"wrap",mt:1.3}}><Chip color="primary" label={`${topicData.summary.tickets} tickets`}/><Chip label={`${topicData.summary.workItems} Azure`}/><Chip label={`${topicData.summary.knownProblems} problemas conhecidos`}/><Chip label={`${topicData.summary.clients} clientes`}/><Chip label={`${topicData.summary.evidence} evidências técnicas`}/><Chip label={`${topicData.summary.rules} regras`}/></Stack></CardContent></Card>
{topicData.signals.length>0&&<Alert severity={topicData.summary.strongRecurrence>=3?"warning":"info"}><Typography sx={{fontWeight:850,mb:.4}}>Leitura investigativa</Typography>{topicData.signals.map((signal,i)=><Typography key={i} variant="body2">• {signal}</Typography>)}</Alert>}
{(topicView==="all"||topicView==="tickets"||topicView==="azure")&&<Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",xl:topicView==="all"?"1fr 1fr":"1fr"},gap:1.5}}>
{(topicView==="all"||topicView==="tickets")&&<Card variant="outlined" sx={{borderTop:"2px solid",borderTopColor:"primary.main"}}><CardContent><Stack direction="row" sx={{alignItems:"center",mb:1}}><Typography sx={{fontWeight:850}}>Tickets correlacionados</Typography><SectionInfo title="Atendimentos que compartilham conceitos com o contexto pesquisado. O percentual representa aderência textual/técnica, não probabilidade de mesma causa."/></Stack>{topicData.tickets.slice(0,12).map(x=><Box key={x.movideskId} onClick={()=>setDetail({kind:"ticket",title:`#${x.movideskId} · ${x.subject}`,subtitle:x.client??undefined,path:`/tickets?movidesk=${x.movideskId}`,score:x.score,meta:[x.status,x.matchedTerms.join(", ")].filter(Boolean)})} sx={{p:1,borderRadius:2,cursor:"pointer","&:hover":{bgcolor:"action.hover"}}}><Stack direction="row" spacing={1} sx={{alignItems:"center"}}><Chip size="small" color={x.score>=60?"success":x.score>=40?"warning":"default"} label={`${x.score}%`}/><Typography sx={{fontWeight:750,flex:1}}>#{x.movideskId} · {x.subject}</Typography></Stack><Typography variant="caption" color="text.secondary">{[x.client,x.status,x.matchedTerms.join(", ")].filter(Boolean).join(" · ")}</Typography></Box>)}</CardContent></Card>}
{(topicView==="all"||topicView==="azure")&&<Card variant="outlined" sx={{borderTop:"2px solid",borderTopColor:"info.main"}}><CardContent><Stack direction="row" sx={{alignItems:"center",mb:1}}><Typography sx={{fontWeight:850}}>Desenvolvimento relacionado</Typography><SectionInfo title="Correções, Evoluções e APOIOs do Azure relacionados aos conceitos investigados, incluindo versão quando disponível."/></Stack>{topicData.workItems.slice(0,12).map(x=><Box key={x.id} onClick={()=>{const path=`${x.workItemType.toLowerCase().includes("apoio")?"/apoios":x.workItemType.toLowerCase().includes("evolu")?"/evolucoes":"/correcoes"}?task=${x.id}`;setDetail({kind:"azure",title:`#${x.id} · ${x.title}`,subtitle:x.workItemType,path,score:x.score,meta:[x.state,x.client??"",x.deliveredVersion??x.registeredVersion??""].filter(Boolean)})}} sx={{p:1,borderRadius:2,cursor:"pointer","&:hover":{bgcolor:"action.hover"}}}><Stack direction="row" spacing={1} sx={{alignItems:"center"}}><Chip size="small" label={`${x.score}%`}/><Typography sx={{fontWeight:750,flex:1}}>#{x.id} · {x.title}</Typography></Stack><Typography variant="caption" color="text.secondary">{[x.workItemType,x.state,x.client,x.deliveredVersion??x.registeredVersion].filter(Boolean).join(" · ")}</Typography></Box>)}</CardContent></Card>}
</Box>}
{(topicView==="all"||topicView==="knowledge")&&topicData.knownProblems.length>0&&<Card variant="outlined"><CardContent><Stack direction="row" spacing={1} sx={{alignItems:"center",mb:1}}><Typography sx={{fontWeight:850}}>Soluções e Problemas Conhecidos</Typography><Button size="small" onClick={()=>navigate(`/problemas-conhecidos?q=${encodeURIComponent(topicData.query)}`)}>Abrir quadro</Button></Stack><Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",lg:"repeat(2,1fr)"},gap:1}}>{topicData.knownProblems.slice(0,8).map(x=><Box key={x.id} sx={{p:1.2,border:"1px solid",borderColor:"divider",borderRadius:2}}><Stack direction="row" spacing={.7} sx={{alignItems:"center",mb:.5}}><Chip size="small" color={x.score>=60?"success":"default"} label={`${x.score}%`}/><Chip size="small" variant="outlined" label={x.status}/><Typography sx={{fontWeight:800}}>{x.title}</Typography></Stack><Typography variant="body2" color="text.secondary">{x.symptom}</Typography><Typography variant="body2" sx={{mt:.7,fontWeight:700}}>{x.technicalSolution||x.workaround||x.solution}</Typography></Box>)}</Box></CardContent></Card>}
{(topicView === "all" || topicView === "technical") && (
  <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
    <Card variant="outlined" sx={{ flex: 1, borderTop: "2px solid", borderTopColor: "success.main" }}>
      <CardContent>
        <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
          <Typography sx={{ fontWeight: 850 }}>Regra × evidência</Typography>
          <SectionInfo title="Cruza o contexto pesquisado com a base estrutural do SIMER e as Regras do Sistema. O caminho apresentado é uma trilha técnica para validação, não confirmação automática de causa." />
        </Stack>
        {topicData.evidence.length ? (
          topicData.evidence.slice(0, 10).map((x) => (
            <Box
              key={x.id}
              sx={{ p: 1, borderRadius: 2, border: "1px solid", borderColor: "divider", bgcolor: "action.hover" }}
            >
              <Typography sx={{ fontWeight: 750 }}>{x.title}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .35 }}>Caminho no SIMER</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{[x.mapName, x.path, x.title].filter(Boolean).join(" → ")}</Typography>
            </Box>
          ))
        ) : (
          <Alert severity="info">Nenhuma evidência técnica correlacionada.</Alert>
        )}
      </CardContent>
    </Card>
    <Card variant="outlined" sx={{ flex: 1 }}>
      <CardContent>
        <HubCardHeader title="Versões e recorrência" compact />
        {topicData.topVersions.length ? (
          topicData.topVersions.map((x) => (
            <Box
              key={x.version}
              onClick={() =>
                setDetail({
                  kind: "generic",
                  title: `Versão ${x.version}`,
                  subtitle: "Recorrência por versão",
                  score: x.total,
                  meta: [`${x.total} evidências relacionadas ao contexto investigado`],
                })
              }
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                p: 0.8,
                borderRadius: 1.5,
                cursor: "pointer",
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Typography sx={{ fontWeight: 750 }}>{x.version}</Typography>
              <Chip clickable size="small" label={`${x.total} evidências`} />
            </Box>
          ))
        ) : (
          <Alert severity="info">Nenhuma versão recorrente identificada.</Alert>
        )}
      </CardContent>
    </Card>
  </Stack>
)}
</Stack>}
    {data && <TicketInvestigationPanel key={data.ticket.movideskId} data={data} onReport={emitReport} onInvestigate={id => submit(String(id))} />}
<Stack spacing={2}>
  {Object.entries(grouped).map(([type, list]) => (
    <Card key={type} variant="outlined">
      <CardContent>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
          <AnalyticsOutlined fontSize="small" />
          <Typography sx={{ fontWeight: 850 }}>{type}</Typography>
          <Chip size="small" label={list.length} />
        </Stack>
        <Divider sx={{ mb: 1 }} />
        {list.slice(0, 8).map((i) => (
          <Box
            key={i.id}
            onClick={() => setDetail({ kind: "generic", title: i.title, subtitle: i.subtitle, path: i.path })}
            sx={{ p: 1.2, borderRadius: 2, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
          >
            <Typography sx={{ fontWeight: 750 }}>{i.title}</Typography>
            <Typography variant="caption" color="text.secondary">{i.subtitle}</Typography>
          </Box>
        ))}
      </CardContent>
    </Card>
  ))}
</Stack>
{topicData && (
  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", xl: "minmax(0,.8fr) minmax(0,1.2fr)" }, gap: 1.5, mb: 2 }}>
    <Card variant="outlined">
      <CardContent>
        <HubCardHeader title="Distribuição das evidências" compact />
        <Box sx={{ height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={[
                  { name: "Tickets", value: topicData.summary.tickets },
                  { name: "Azure", value: topicData.summary.workItems },
                  { name: "Conhecimento", value: topicData.summary.knownProblems },
                  { name: "Técnicas", value: topicData.summary.evidence },
                ].filter((x) => x.value > 0)}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={3}
              >
                {["#18C77A", "#4C8DFF", "#A78BFA", "#F59E0B"].map((fill, i) => <Cell key={i} fill={fill} />)}
              </Pie>
              <ChartTooltip />
            </PieChart>
          </ResponsiveContainer>
        </Box>
      </CardContent>
    </Card>
    <Card variant="outlined">
      <CardContent>
        <HubCardHeader title="Versões mais relacionadas" compact />
        <Box sx={{ height: 220 }}>
          {topicData.topVersions.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topicData.topVersions.slice(0, 8)} layout="vertical">
                <CartesianGrid horizontal={false} />
                <XAxis type="number" allowDecimals={false} />
                <YAxis type="category" dataKey="version" width={92} />
                <ChartTooltip />
                <Bar dataKey="total" name="Evidências" radius={[0, 6, 6, 0]} fill="#18C77A" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Box sx={{ height: "100%", display: "grid", placeItems: "center" }}>
              <Typography variant="body2" color="text.secondary">Sem versões relacionadas.</Typography>
            </Box>
          )}
        </Box>
      </CardContent>
    </Card>
  </Box>
)}
{topicData && <GuidedInvestigation key={`topic:${topicData.query}`} subject={topicData.query} topicSummary={topicData.summary} />}
<DetailDrawer open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.title ?? "Detalhes da investigação"}
  eyebrow={detail?.kind === "ticket" ? "Atendimento" : detail?.kind === "azure" ? "Azure DevOps" : "Referência"}
  subtitle={detail?.subtitle} actions={detail?.path && <Button component={Link} to={detail.path} size="small" variant="outlined">Abrir rotina</Button>}>
  {typeof detail?.score === "number" && <Chip label={detail.kind === "generic" ? `${detail.score} evidências` : `Aderência ${detail.score}%`} />}
  <Stack spacing={.75} sx={{ mt: 1.15 }}>
    {detail?.meta?.map((text, index) => <Typography key={index} variant="body2">{text}</Typography>)}
  </Stack>
</DetailDrawer>
</Box>;
}

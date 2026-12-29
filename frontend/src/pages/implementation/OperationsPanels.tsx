import {useEffect, useState} from "react";
import {Alert,Box,Button,ButtonBase,Checkbox,Chip,FormControlLabel,LinearProgress,Stack,Typography} from "@mui/material";
import {ChecklistOutlined,GroupsOutlined,TodayOutlined,VerifiedOutlined} from "@mui/icons-material";
import {ExecutiveSection} from "../../components/ExecutiveSection";
import {api,getApiErrorMessage} from "../../services/api";
import {GridTable} from "./Records";
import {MatrixReview} from "./Tracking";
import type {View, Report} from "./monitoring";
import {formatDate, pendingByConsultant, recordKey, lacksSla, scopeOf, short, type Data, type Entry, type Explore, type Filter, type Member, type Project} from "./portfolio";
import {dailyWork, dateOf, readinessLabels, readinessPercent, timeline, workload} from "./operations";

const row={display:"flex",alignItems:"center",gap:1,flexWrap:"wrap"} as const;
type Props={data:Data;report:Report;view:View;filters:Filter;explore:Explore};
const keyFor=(user:number,f:Filter)=>"hub:implantacao:leitura:"+JSON.stringify([user,f.phase,f.scope,f.client,f.person,f.creator]);
function read(key:string) {try{return localStorage.getItem(key);}catch{return null;}}
function write(key:string,value:string){try{localStorage.setItem(key,value);}catch{/* Armazenamento privado desabilitado. */}}

export function Today({data,filters,explore,user,view,report}:Props & {user:number}){
  const key=keyFor(user,filters);
  const [after,setAfter]=useState(()=>read(key));
  const [expanded,setExpanded]=useState(false);
  const [showRisks,setShowRisks]=useState(false);
  const {urgent,risks,updates,deadlines,critical,blocked,missingSla,evolutions,commitments}=dailyWork(view,data.today,data.asOf,after??data.today+"T00:00:00-03:00");
  const risky=report.projects.filter(r=>["Crítico","Atenção"].includes(r.level));
  const [entered]=useState(data.asOf);
  useEffect(()=>{write(key,entered);},[key,entered]);
  const split=(group:typeof deadlines.today)=>({
    items:[...group.tickets,...group.tasks],
    detail:group.tickets.length+" "+(group.tickets.length===1?"ticket":"tickets")+" · "+
      group.tasks.length+" "+(group.tasks.length===1?"tarefa":"tarefas"),
  });
  const tiles=[
    {title:"SLA vencido",...split(deadlines.expired),color:"error"},
    {title:"Para hoje",...split(deadlines.today),color:"warning"},
    {title:"Próximos 3 dias",...split(deadlines.soon),color:"info"},
    {title:"Tarefas bloqueadas",items:blocked,detail:"Azure DevOps",color:"warning"},
    {title:"Tickets críticos",items:critical,detail:"Movidesk",color:"error"},
  ];
  const priorities:Entry[]=[...urgent.map(t=>t.task),...risks];
  const updatesOf=(ticket:boolean)=>updates.filter(t=>("subject" in t)===ticket);
  return <ExecutiveSection compact title="Minha Central" icon={<TodayOutlined/>}
    subtitle={formatDate(filters.from)+" a "+formatDate(filters.to)+(filters.includePrevious?" · Inclui pendências anteriores":"")+" · Prazos avaliados em "+formatDate(data.today)}
    action={<Button size="small" variant="outlined" disabled={!risky.length} aria-expanded={showRisks} onClick={()=>setShowRisks(!showRisks)}>Projetos em risco · {risky.length}</Button>}>
    <Box sx={{display:"grid",gap:1,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,165px),1fr))"}}>
      {tiles.map(({title,items,color,detail})=><ButtonBase key={title} disabled={!items.length} onClick={()=>explore(title,items)}
        sx={{p:1.4,alignItems:"start",flexDirection:"column",border:1,borderRadius:"12px",borderColor:"divider",bgcolor:"action.hover",
          "&:hover":{borderColor:color+".main"},"&:focus-visible":{outline:"2px solid"}}}>
        <Typography variant="caption" sx={{fontWeight:700,color:"text.secondary"}}>{title}</Typography>
        <Typography variant="h5" sx={{fontWeight:800,color:theme=>items.length?color+(theme.palette.mode==="light"?".dark":".light"):"text.secondary"}}>{items.length}</Typography>
        <Typography variant="caption" color="text.secondary">{detail}</Typography>
      </ButtonBase>)}
    </Box>
    <Box sx={{...row,mt:1.25,gap:.75}}>
      <Typography variant="body2" sx={{fontWeight:700,mr:.5}}>Compromissos das tarefas</Typography>
      {commitments.map(({title,items,registered})=><Chip key={title} size="small" variant="outlined"
        label={title+" · "+(registered?items.length:"—")}
        color={items.length?"primary":"default"}
        onClick={items.length?()=>explore(title,items):undefined}/>)}
      {commitments.some(c=>!c.registered) && <Typography variant="caption" color="text.secondary">— sem registro nas tarefas ativas</Typography>}
      {!!evolutions.length && <Button size="small" onClick={()=>explore("Evoluções ativas · Previsão de entrega",evolutions)}>
        Evoluções por escopo · {evolutions.length}
      </Button>}
      {!!missingSla.length && <Button size="small" sx={{ml:"auto"}} onClick={()=>explore("Tarefas ativas sem SLA",missingSla)}>
        Sem SLA no Azure · {missingSla.length}
      </Button>}
    </Box>
    <Box sx={{...row,mt:1.5}}>
      <Typography variant="subtitle2" sx={{fontWeight:800,mr:"auto"}}>Prioridades de hoje · {priorities.length}</Typography>
      {priorities.length>4 && <Button size="small" onClick={()=>setExpanded(!expanded)}>{expanded?"Mostrar menos":"Ver todas"}</Button>}
    </Box>
    {priorities.slice(0,expanded?undefined:4).map((item,i)=><Box key={recordKey(item)} sx={{...row,borderBottom:1,borderColor:"divider",py:.5}}>
      <Button size="small" sx={{flex:"1 1 235px",justifyContent:"start",textAlign:"left",overflowWrap:"anywhere"}} onClick={()=>explore("Prioridade",[item])}>
        #{item.id} · {short(item.client)} · {"subject" in item?item.subject:item.title}</Button>
      <Typography variant="caption">{item.owner||"Sem responsável"}</Typography>
      <Chip size="small" variant="outlined" label={"subject" in item?item.overdue?"Ticket vencido":item.critical?"Ticket crítico":"Vence hoje":urgent[i].label}/>
    </Box>)}
    {!priorities.length && <Typography color="text.secondary" variant="body2">Sem bloqueios, atrasos ou compromissos para hoje nos registros disponíveis.</Typography>}
    <Box sx={{...row,mt:1.25}}>
      <Typography variant="body2" sx={{mr:"auto"}}>{after?"Mudanças desde o último acesso neste dispositivo":"Mudanças de hoje no primeiro acesso"}</Typography>
      {[true,false].map(isTicket=>{
        const items=updatesOf(isTicket),label=isTicket?"Tickets":"Tarefas";
        return <Button size="small" key={label} variant="outlined" disabled={!items.length} onClick={()=>explore(label+" atualizados",items)}>{label} · {items.length}</Button>;
      })}
      {!!updates.length && <Button size="small" onClick={()=>{write(key,data.asOf);setAfter(data.asOf);}}>Marcar como vistas</Button>}
    </Box>
    {showRisks && <Stack sx={{gap:1,mt:1}}>
      {risky.map(r=><Box key={r.p.client} sx={{...row,borderTop:1,borderColor:"divider",pt:1}}>
        <Chip size="small" color={r.level==="Crítico"?"error":"warning"} label={r.level+" · "+r.score+" pts"}/>
        <Typography variant="body2" sx={{flex:"1 1 250px"}}><strong>{short(r.p.client)}</strong> · {r.reasons.join(", ")}</Typography>
        {r.pending.length>0 && <Button size="small" onClick={()=>explore("Tarefas · "+r.p.client,r.pending)}>Tarefas · {r.pending.length}</Button>}
        {r.rows.length>0 && <Button size="small" onClick={()=>explore("Tickets · "+r.p.client,r.rows)}>Tickets · {r.rows.length}</Button>}
      </Box>)}
    </Stack>}
  </ExecutiveSection>;
}

export function Capacity({data,report,view,filters,explore,people}:Props & {people:Member[]}) {
  const team=people.filter(u=>(!filters.person||u.id===filters.person)&&(!filters.creator||filters.creator===u.id))
    .map(u=>({u,...workload(u,report,view,data.today)})).filter(r=>r.projects.length||r.tickets.length)
    .sort((a,b)=>b.points-a.points);
  const max=Math.max(1,...team.map(r=>r.points));
  return <ExecutiveSection compact title="Distribuição da equipe" icon={<GroupsOutlined/>}
    subtitle="Carga relativa no recorte. Um ponto por projeto ativo, virada próxima, projeto crítico, tarefa ativa vinculada aos atendimentos do consultor e chamado crítico. A barra compara com a maior carga da equipe.">
    <GridTable labels={["Consultor","Carga relativa","Projetos simultâneos","Viradas próximas","Tarefas ativas","Críticos","Pendências por cliente"]}
      rows={team.map(({u,projects,points,near,active,critical,tickets})=>{
        const cell=(label:string,items:Entry[])=><Button key={label} size="small" disabled={!items.length} onClick={()=>explore(label+" · "+u.name,items)}>{items.length}</Button>;
        const clients=[...new Set(tickets.filter(t=>t.open).map(t=>t.client))];
        return {id:u.id,cells:[u.name,<Stack key="load" sx={{minWidth:115,gap:.4}}><strong>{points} pts</strong>
          <LinearProgress variant="determinate" value={100*points/max} aria-label={"Carga de "+u.name}/></Stack>,
          <Typography key="p" variant="body2" sx={{maxWidth:240,whiteSpace:"normal"}}>{projects.length} · {projects.map(r=>short(r.p.client)).join(", ")||"—"}</Typography>,
          near.map(r=>short(r.p.client)+" "+formatDate(r.p.forecast)).join(", ")||"—",cell("Tarefas",active),cell("Críticos",critical),
          <Box key="clients" sx={{...row,minWidth:175,maxWidth:320}}>{clients.map(c=>{
            const items=tickets.filter(t=>t.open&&t.client===c);
            return <Chip key={c} size="small" label={short(c)+" · "+items.length} onClick={()=>explore(u.name+" · "+c,items)}/>;
          })}{!clients.length&&"—"}</Box>]};
      })}/>
  </ExecutiveSection>;
}

export function Diagnostics({data,view,report,filters,explore,refresh,people}:Props & {refresh:()=>void;people:Member[]}){
  const noLead=report.projects.filter(r=>!r.p.lead&&!r.p.productionOnly);
  const authors=new Set(view.matching.flatMap(t=>t.creators??[]));
  const missing=people.filter(m=>!authors.has(m.id) && (!filters.creator||filters.creator===m.id) && (!filters.person||filters.person===m.id)
    && report.projects.some(({p})=>p.consultants.includes(m.id)||m.rosterProjects?.includes(p.client)));
  const pending=[...new Set([...pendingByConsultant(data,filters).values()].flat())];
  const groups:[string,Entry[]][]=[
    ["Sem atendimento vinculado",view.tasks.filter(t=>!t.linked.length)],
    ["Tarefas ativas sem SLA",view.tasks.filter(lacksSla)],
    ["Evoluções sem escopo",view.tasks.filter(t=>t.active && scopeOf(t)==="Sem escopo definido")],
    ["Ticket aberto com todas as tarefas encerradas",view.backlog.filter(t=>t.taskLinks.length&&t.taskLinks.every(l=>!l.active))],
    ["Ticket encerrado com tarefa ativa",view.tickets.filter(t=>!t.open&&t.taskLinks.some(l=>l.active))],
  ];
  return <ExecutiveSection compact title="Confiabilidade da carteira" icon={<VerifiedOutlined/>}
    subtitle="Os cruzamentos indicam casos para conferir. Uma tarefa encerrada pode aguardar validação do cliente.">
    <Box sx={row}>{groups.map(([title,items])=><Button key={title} disabled={!items.length} size="small" variant="outlined" onClick={()=>explore(title,items)}>{title} · {items.length}</Button>)}
      {!!pending.length &&
        <MatrixReview refresh={refresh} pending={{name:"SIAGRI",ids:pending}}/>}
    </Box>
    <Stack sx={{mt:1.5,gap:.6}}>
      <Typography variant="body2">Projetos sem liderança · {noLead.map(r=>short(r.p.client)).join(", ")||"Nenhum"}</Typography>
      <Typography variant="body2">Consultores sem abertura identificada no histórico da seleção · {missing.map(m=>m.name).join(", ")||"Nenhum"}</Typography>
      {!!missing.length && <Typography variant="caption" color="text.secondary">Confira o nome e o e-mail no Movidesk e os vínculos SIAGRI. A ausência de registros também pode indicar que não houve abertura.</Typography>}
      {data.monitoring?.issues?.map(i=><Alert key={i.source} severity="warning">{i.source} · Falha em {dateOf(i.at)} · {i.errors==null?"Ciclo interrompido":i.errors+" registros com erro"}</Alert>)}
    </Stack>
  </ExecutiveSection>;
}

export function ProjectHistory({p,data,report,view,explore,canEdit,refresh}:{p:Project;data:Data;report:Report;view:View;explore:Explore;canEdit:boolean;refresh:()=>void}){
  const plan=data.monitoring?.plan;
  const saved=plan?.readiness?.find(r=>r.client===p.client);
  const [draft,setDraft]=useState<{items:string[];base?:string}|null>(null);
  const checked=draft?.items??saved?.checked??[];
  const conflict=!!draft && draft.base!==saved?.at;
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [show,setShow]=useState(false);
  const all=Object.keys(readinessLabels);
  const pending=all.filter(k=>!checked.includes(k));
  const risks=report.projects.find(r=>r.p.client===p.client)?.reasons??[];
  const events=timeline(p,view.tickets.filter(t=>t.client===p.client),view.tasks.filter(t=>t.client===p.client),report);
  const disabled=!canEdit||!!p.live||!!p.pending||busy||conflict;
  async function save(){
    if(!plan||disabled)return;
    setBusy(true);setError("");
    try{
      await api.put("/implementation/monitoring",{kind:"readiness",client:p.client,checked,revision:plan.revision,portfolioRevision:data.config.revision});
      setDraft(null);refresh();
    }catch(e){setError(getApiErrorMessage(e,"Não foi possível salvar a prontidão."));}
    finally{setBusy(false);}
  }
  return <Stack sx={{gap:1}}>
    {plan && !p.pending && (!p.live||saved) && <Box component="details">
      <Box component="summary" sx={{cursor:"pointer",fontSize:14,fontWeight:750}}>
        <ChecklistOutlined fontSize="small" sx={{verticalAlign:"middle",mr:.5}}/>Prontidão para virada · {readinessPercent(checked)}%
      </Box>
      {draft && <Typography variant="caption" color="warning.main">Alterações ainda não salvas</Typography>}
      <Typography variant="caption">Conferência manual · {pending.length} pendências. {saved && "Última revisão em "+dateOf(saved.at)}</Typography>
      <Stack>{all.map(k=><FormControlLabel key={k} disabled={disabled} label={readinessLabels[k]}
        control={<Checkbox size="small" checked={checked.includes(k)} onChange={(_,v)=>setDraft({items:v?[...checked,k]:checked.filter(c=>c!==k),base:saved?.at})}/>}/>)}</Stack>
      {conflict && <Alert severity="warning" action={<Button size="small" onClick={()=>setDraft(null)}>Usar versão salva</Button>}>Outra pessoa atualizou a conferência. Revise suas marcações antes de recarregar.</Alert>}
      {error&&<Alert severity="warning">{error}</Alert>}
      {!disabled && <Button size="small" variant="outlined" disabled={!draft} onClick={()=>void save()}>Salvar checklist</Button>}
    </Box>}
    {risks.length>0 && <Typography variant="caption" color="warning.main">{risks.join(" · ")}</Typography>}
    <Box component="details">
      <Box component="summary" sx={{cursor:"pointer",fontSize:14,fontWeight:750}}>Linha do tempo · {events.length} eventos</Box>
      <Typography variant="caption">Marcos do projeto, registros da carteira selecionada e últimos movimentos do Hub.</Typography>
      {events.slice(0,show?undefined:6).map(({at,label,record},i)=><Box key={i} sx={{pl:1.25,my:1,borderLeft:2,borderColor:record?"info.main":"divider"}}>
        <Typography variant="caption" color="text.secondary">{dateOf(at)}</Typography>
        {record?<Button size="small" sx={{display:"block",textAlign:"left",py:0,px:0}} onClick={()=>explore(label,[record])}>{label}</Button>:<Typography variant="body2">{label}</Typography>}
      </Box>)}
      {events.length>6 && <Button size="small" onClick={()=>setShow(!show)}>{show?"Mostrar menos":"Ver histórico completo"}</Button>}
    </Box>
  </Stack>;
}

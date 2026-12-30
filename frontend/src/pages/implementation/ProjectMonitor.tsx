import { Collections } from "./Collections";
import { CopyText } from "./ContactEditor";
import { executive } from "./operations";
import { useState } from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, GlobalStyles, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { AssignmentOutlined, FlagOutlined, InsightsOutlined } from "@mui/icons-material";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { SectionInfo } from "../../components/SectionInfo";
import { GridTable } from "./Records";
import { formatDate, selectPortfolio, short, type Explore, type Data, type Filter, type Task, type Ticket } from "./portfolio";
import { getEntry, latest, pending, stabilization, taskStage, type Report, type View } from "./monitoring";
import { meetingSheets, workbook } from "./meeting";
import { PlanDialog, type Edit } from "./PlanDialog";

type Props = {
  report: Report; data: Data; filters: Filter; view: View; user: number; canEdit: boolean;
  records: Task[]; explore: Explore; refresh: () => void; open: (t: Ticket | Task) => void; tab: number;
  navigate: (tab: number, project?: string) => void;
};
const flex = {display:"flex",alignItems:"center",gap:1,flexWrap:"wrap"} as const;
const wrap = {minWidth:155,maxWidth:275,whiteSpace:"normal",overflowWrap:"anywhere"} as const;
const severity = (s:string) => s==="Crítico" ? "error" : s==="Atenção" ? "warning" : s==="Normal" ? "success" : "default";

export function SourceHealth({ data,offline }: {data: Data;offline:boolean}) {
  const m = data.monitoring;
  if (!m) return <Alert severity="warning">Não foi possível verificar as fontes e o plano de ação. Atualize a Central.</Alert>;
  const stale = (date:string|null) => !date || Date.parse(data.asOf)-Date.parse(date) > (m.plan?.rules.staleMinutes ?? 120)*60000;
  const old = stale(m.movidesk)||stale(m.azure);
  const format = (date:string|null) => date ? new Date(date).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}) : "sem registro";
  return <Box sx={{...flex, color: theme=>offline || old || m.issues?.length?(theme.palette.mode==="dark"?"warning.light":"warning.dark"):"text.secondary"}}>
    <Typography variant="caption" sx={{fontWeight:700}}>{offline?"Reconectando · últimos dados disponíveis":m.issues?.length?"Falha na sincronização · consulte Riscos e qualidade":old?"Fonte sem atualização recente":"Atualização automática"}</Typography>
    <Typography variant="caption">Movidesk · {format(m.movidesk)}　 Azure · {format(m.azure)}</Typography>
    <SectionInfo title="Horários de Brasília. O painel acompanha cada sincronização concluída. Atualizar consulta a base do Hub. O tempo de resposta depende das APIs e dos limites configurados." />
  </Box>;
}

export function ProjectMonitor({report, data, filters, view, user, canEdit, refresh, open, explore, records, tab, navigate}:Props) {
  const [edit,setEdit] = useState<Edit|null>(null);
  const [meeting,setMeeting] = useState(false);
  const [page,setPage] = useState<number|null>(null);
  const summary = data.signals && tab===5 ? executive(data,filters,view,report) : [];
  const [days,setDays] = useState(30);
  const [stage,setStage] = useState("");
  const [showClosed,setShowClosed] = useState(false);
  const metric = (text: string, items: (Ticket | Task)[]) =>
    <Button key={text} size="small" disabled={!items.length} aria-label={text+" · "+items.length} onClick={()=>explore(text,items)}>{items.length}</Button>;

  const plan = data.monitoring?.plan;
  const implementation = filters.phase==="implementation";
  const write = canEdit && !!plan && implementation;
  const projects = report.projects.filter(r=>!implementation || !r.p.live);
  const tasks = view.tasks.filter(t=>!stage || taskStage(t,report.selected)===stage);
  const entries = report.selected.filter(e=>showClosed || pending(e)).sort((a,b)=>latest(a).due.localeCompare(latest(b).due));
  const sheets = meeting ? meetingSheets(data,filters,view,report) : [];
  function exportSheet() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([workbook(sheets)],{type:"application/vnd.ms-excel;charset=utf-8"}));
    a.download = "reuniao-simer-"+data.today+".xml";
    a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
  const selectList = (title:string,rows:Ticket[]) => <Button key={title} size="small" variant="outlined" disabled={!rows.length}
    onClick={()=>explore(title,rows)}>{title} · {rows.length}</Button>;
  return <>
    {tab===0 && <ExecutiveSection compact title={implementation?"Saúde dos projetos":"Acompanhamento da produção"} icon={<FlagOutlined />}
      subtitle={implementation?"Situação atual dos projetos selecionados. Selecione o nome para ver as entregas.":"Atendimentos após a entrada em produção."}
      action={<Box sx={flex}>
        <Button size="small" variant="outlined" onClick={()=>{setPage(null);setMeeting(true);}}>Relatório da reunião</Button>
      </Box>}>
      <GridTable labels={["Projeto","Saúde","Go-live","Abertos","Críticos","Bloqueios","Pendências","Consultores"]}
        rows={projects.map(r=>({id:r.p.client,cells:[
          <Button key="project" onClick={()=>navigate(8,r.p.client)} sx={{...wrap,minWidth:100,justifyContent:"start",textAlign:"left"}}>{short(r.p.client)}</Button>,
          <Chip key="level" size="small" variant="outlined" label={data.signals ? r.level+" · "+r.score+" pts" : r.level} color={severity(r.level)} />,
          <Stack key="date"><strong>{formatDate(r.p.live||r.p.forecast)}</strong>
            {!r.p.live && r.days!==null && <Typography color={r.days<=report.rules.criticalDays?"warning.main":"text.secondary"} variant="caption">
              {r.days===0?"Hoje":r.days<0?`Atraso de ${-r.days} dia(s)`:`Em ${r.days} dia(s)`}</Typography>}</Stack>,
          metric("Abertos · "+short(r.p.client),r.rows),
          metric("Críticos · "+short(r.p.client),r.rows.filter(t=>t.critical)),
          metric("Bloqueios · "+short(r.p.client),r.pending.filter(t=>t.active&&t.blocked)),
          <Stack key="risks" sx={wrap}><Typography variant="body2">{r.reasons.join(" · ")||"—"}</Typography>
            {r.p.blocker && <Typography variant="caption" color="warning.main">{r.p.blocker}</Typography>}
            {!!r.commitments.length && plan && <Button size="small" onClick={()=>navigate(7,r.p.client)}>{r.commitments.length} compromissos</Button>}</Stack>,
          <Typography key="team" sx={wrap} variant="body2">{r.team.join(", ")||"Sem vínculo"}</Typography>,
        ]}))}/>
      <Box sx={{...flex,mt:1.25}}>
        {selectList(`Sem movimento ≥ ${report.rules.idleHours}h`,report.idle)}
        {selectList(`Vencem em até ${report.rules.slaHours}h`,report.due)}
        {selectList("Reabertos no período",report.reopened)}
        {selectList("Cancelamento com ticket aberto",view.backlog.filter(t=>t.taskLinks.some(l=>/cancel/i.test(l.state??""))))}
        <SectionInfo title={`Cada bloqueio, impedimento ou ticket crítico soma ${report.rules.impactWeight} pontos. Cada atraso soma ${report.rules.deadlineWeight} e cada dependência soma ${report.rules.dependencyWeight}. Projetos ativos ficam críticos a partir de ${report.rules.criticalScore} pontos, com previsão vencida ou com pendência nos ${report.rules.criticalDays} dias anteriores à virada. Fase bloqueada é sempre crítica. O plano de ação considera o projeto inteiro.`} />
      </Box>
    </ExecutiveSection>}
    {tab===7 && <ExecutiveSection compact title="Plano de ação" icon={<AssignmentOutlined />} subtitle="Compromissos do projeto, independentemente do período dos tickets."
      action={<Box sx={flex}>
        <Button size="small" onClick={()=>setShowClosed(!showClosed)}>{showClosed?"Só pendentes":"Incluir encerrados"}</Button>
        {write && <Button variant="contained" size="small" onClick={()=>setEdit({kind:"action",client:filters.client})}>Nova ação</Button>}
      </Box>}>
      {!plan ? <Alert severity="warning">Plano indisponível. Atualize a Central.</Alert> :
        <GridTable labels={["Projeto","Ação ou validação","Responsável","Prazo","Situação","Vínculo","Histórico"]} rows={entries.map(e=>{
          const last=latest(e);
          const overdue=pending(e)&&last.due<data.today;
          const ticket = e.ticket && data.tickets.find(t=>t.client===e.client && t.id===e.ticket);
          const task = e.task && records.find(t=>t.client===e.client && t.id===e.task);
          return {id:e.id,cells:[short(e.client),<Typography key="title" variant="body2" sx={wrap}>{last.title}</Typography>,
            last.owner,<Stack key="due" sx={{color:overdue?"error.main":"text.primary"}}>{formatDate(last.due)}{overdue&&<small>Vencido</small>}</Stack>,
            last.status,<Stack key="refs" sx={{alignItems:"start"}}>
              {ticket ? <Button size="small" onClick={()=>open(ticket)}>#{ticket.id}</Button> : e.ticket ? "#"+e.ticket : null}
              {task ? <Button size="small" onClick={()=>open(task)}>Tarefa {task.id}</Button> : e.task ? "Tarefa "+e.task : null}
              {e.version}
            </Stack>,
            <Button key="edit" size="small" onClick={()=>setEdit({kind:e.kind,entry:e})}>Abrir ({e.changes.length})</Button>]};
        })}/>}
    </ExecutiveSection>}
    {tab===8 && data.signals && <Collections key={stage} tasks={tasks} today={data.today} asOf={data.asOf} open={open}/>}
    {tab===8 && <ExecutiveSection compact title="Central de entregas" subtitle="Uma linha por projeto e tarefa. A versão é a informada na entrega do Azure. A confirmação pelo cliente é manual."
      action={<TextField size="small" select label="Etapa da entrega" sx={{minWidth:225}} value={stage||"*"} onChange={e=>setStage(e.target.value==="*"?"":e.target.value)}>
        <MenuItem value="*">Todas</MenuItem>
        {[...new Set(view.tasks.map(t=>taskStage(t,report.selected)))].map(s=><MenuItem key={s} value={s}>{s}</MenuItem>)}
      </TextField>}>
      <GridTable labels={["Projeto","Tarefa","Tickets","Status","Versão","Escopo de entrega","Etapa","Responsável","Validação"]} rows={tasks.map(t=>{
        const entry=getEntry(report.selected,t);
        return {id:t.client+":"+t.id,open:()=>open(t),cells:[short(t.client),<Button key="item" onClick={()=>open(t)}>#{t.id}</Button>,
          <Box key="tickets" sx={wrap}>{t.linked.length ? t.linked.map(id=>{
            const ticket = data.tickets.find(row=>row.id===id && row.client===t.client);
            return ticket ? <Button size="small" key={id} onClick={()=>open(ticket)}>#{id}</Button> : "#"+id;
          }) : "—"}</Box>,t.state,t.version||"—",t.deliveryScope||"—",taskStage(t,report.selected),
          entry?latest(entry).owner:t.owner,
          t.version && (entry || write) ? <Button key="validation" onClick={()=>setEdit({kind:"delivery",task:t,entry})}>{entry?"Histórico":"Registrar"}</Button>:"—"]};
      })}/>
      <Box sx={{...flex,mt:1.5}}>{selectList("Sem tarefa",view.backlog.filter(t=>!t.taskLinks.length))}{selectList("Em desenvolvimento",view.backlog.filter(t=>t.development))}</Box>
    </ExecutiveSection>}
    {tab===9 && data.production && <ExecutiveSection compact title="Estabilização pós-go-live"
      subtitle="Dias corridos após a virada, limitados ao período geral. Selecione Produção para escolher um cliente."
      action={<TextField select size="small" label="Janela" value={days} onChange={e=>setDays(Number(e.target.value))} sx={{minWidth:145}}>
        {[7,15,30,60,90].map(n=><MenuItem key={n} value={n}>{n} dias</MenuItem>)}
      </TextField>}>
      <GridTable labels={["Cliente","Virada","De","Até","Abertos na janela","Ainda abertos","Críticos atuais","Dúvidas / treinamento","Correções ativas","Suporte","Recorrência por setor e categoria"]}
        rows={stabilization(data,filters,user,days,selectPortfolio).map(r=>({id:r.p.client,cells:[short(r.p.client),formatDate(r.p.live),formatDate(r.from),formatDate(r.to),metric("Aberturas",r.rows),metric("Em aberto",r.rows.filter(t=>t.open)),metric("Críticos",r.rows.filter(t=>t.critical)),
          metric("Treinamento",r.trainingRows),metric("Correções",r.correctionRows),metric("Suporte",r.rows.filter(t=>t.support&&t.open)),<Box key="top" sx={wrap}>{r.top}</Box>]}))}/>
    </ExecutiveSection>}
    {tab===5 && <ExecutiveSection compact title="Movimento e pendências" icon={<InsightsOutlined />}
      subtitle={"Até 14 dias dentro do período selecionado, com término em "+formatDate(filters.to)+". O saldo é a diferença entre aberturas e soluções."}
      action={<Button variant="outlined" onClick={()=>{setPage(null);setMeeting(true);}}>Relatório da reunião</Button>}>
      {summary.length>0 && <Box component="details" sx={{mb:1.5,p:1.5,border:1,borderRadius:2,borderColor:"divider",bgcolor:"action.hover"}}>
        <Box component="summary" sx={{cursor:"pointer",fontWeight:750}}>Resumo para a diretoria</Box>
        <Stack sx={{mt:1,gap:.75}}>
          {summary.map((line,i)=><Typography key={i} variant="body2">{line}</Typography>)}
          <CopyText value={summary.join("\n")} label="Copiar resumo"/>
        </Stack>
      </Box>}
      <GridTable numericSummary labels={["Período","Aberturas","Soluções","Saldo"]} rows={report.weekly.map((w,i)=>({id:i,cells:[formatDate(w.from)+" a "+formatDate(w.to),metric("Aberturas até "+formatDate(w.to),view.opened.filter(t=>t.created>=w.from && t.created<=w.to)),
          metric("Soluções até "+formatDate(w.to),view.solved.filter(t=>t.completed && t.completed>=w.from && t.completed<=w.to)),w.balance]}))}/>
      <Stack spacing={1} sx={{mt:1.5}}>
        <Typography variant="subtitle2">Idade dos atendimentos em aberto</Typography>
        <Box sx={flex}>{["Até 7 dias","8 a 15 dias","16 a 30 dias","Mais de 30 dias"].map((label,i)=><Chip key={label} disabled={!report.ages[i]} onClick={()=>explore(label,report.ageRows[i])} label={label+" · "+report.ages[i]} size="small"/>)}</Box>
        <Typography variant="subtitle2">Pendências por setor</Typography>
        <Box sx={flex}>{[...report.sectors].sort((a,b)=>b[1]-a[1]).map(([s,n])=><Chip key={s} onClick={()=>explore(s,view.backlog.filter(t=>(t.department || "Sem setor")===s))} label={s+" · "+n} variant="outlined" size="small"/>)}
          {!report.sectors.size && "Nenhuma pendência"}</Box>
      </Stack>
    </ExecutiveSection>}
    {edit && plan && <PlanDialog edit={edit} data={data} canEdit={write} close={()=>setEdit(null)} refresh={refresh}/>}
    {meeting && <Dialog open fullScreen={page!==null} maxWidth="lg" fullWidth onClose={()=>setMeeting(false)} className="project-meeting">
      <GlobalStyles styles={{"@media print":{
        "body > :not(.project-meeting), .project-meeting .MuiBackdrop-root, .project-meeting .MuiDialogActions-root":{display:"none !important"},
        "html, body, .project-meeting, .project-meeting .MuiDialog-container, .project-meeting .MuiPaper-root, .project-meeting .MuiDialogContent-root":{
          height:"auto !important",maxHeight:"none !important",width:"100% !important",maxWidth:"none !important",position:"static !important",
          display:"block !important",overflow:"visible !important",margin:"0 !important",boxShadow:"none !important",background:"white !important",color:"black !important"},
        ".project-meeting tr":{breakInside:"avoid"},".project-meeting h3":{breakAfter:"avoid"},"@page":{size:"A4 landscape",margin:"10mm"}
      }}}/>
      <DialogTitle>Reunião de projetos · SIMER</DialogTitle>
      <DialogContent key={page??"all"} dividers>{sheets.map((sheet,i)=><Box key={sheet.name} sx={{"@media screen":{display:page===null || i===Math.min(page,sheets.length-1)?"block":"none"},mb:2,overflowX:"auto","@media print":{display:"block !important",overflow:"visible"},
        "& table":{borderCollapse:"collapse",width:"100%",tableLayout:"fixed",fontSize:page===null?12:15,"@media print":{fontSize:12}},"& th,& td":{textAlign:"left",padding:.6,borderBottom:"1px solid",borderColor:"divider",overflowWrap:"anywhere"}}}>
        <Typography component="h3" variant="subtitle1" sx={{fontWeight:800}}>{sheet.name}</Typography>
        <table><thead><tr>{sheet.headers.map(label=><th key={label}>{label}</th>)}</tr></thead>
          <tbody>{sheet.rows.map((cells,i)=><tr key={i}>{cells.map((cell,j)=><td key={j}>{cell??"—"}</td>)}</tr>)}</tbody>
        </table>
      </Box>)}</DialogContent>
      <DialogActions sx={{flexWrap:"wrap"}}><Button onClick={()=>setMeeting(false)}>Fechar</Button><Button onClick={()=>setPage(page===null?0:null)}>{page===null?"Apresentar":"Ver relatório completo"}</Button>
        {page!==null && <>
          <Button disabled={page===0} onClick={()=>setPage(page-1)}>Anterior</Button>
          <Typography variant="body2">{Math.min(page+1,sheets.length)} / {sheets.length}</Typography>
          <Button disabled={page>=sheets.length-1} onClick={()=>setPage(page+1)}>Próxima</Button>
        </>}
        <Button onClick={exportSheet}>Excel (XML)</Button>
        <Button variant="contained" onClick={()=>window.print()}>Imprimir / PDF</Button></DialogActions>
    </Dialog>}
  </>;
}

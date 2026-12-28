import { TrackingPanel } from "./Tracking";
import { ShareRecordDialog, type ShareRecord } from "../../components/chat/ShareRecordDialog";
import { drilldownRows } from "../../utils/drilldownRows";
import { TicketDrilldownExplorer, type TicketDrilldownFilters } from "../../components/TicketDrilldownExplorer";
import { selectionSheet, workbook } from "./meeting";
import { api,getApiErrorMessage } from "../../services/api";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { canAccessRoutine,isImplementationWorkspace } from "../../utils/routineAccess";
import { DetailSection,DetailFieldGrid as FieldGrid } from "../../components/DetailPanel";
import { useEffect, useState, type ReactNode } from "react";
import { Box, Button, Chip, Alert, Snackbar, LinearProgress, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { DownloadOutlined, ArrowBackRounded, LinkRounded, OpenInNewOutlined, ContentCopyOutlined, ShareOutlined, SearchOffRounded } from "@mui/icons-material";
import { DetailDrawer } from "../../components/DetailDrawer";
import { matchesRecord, recordKey, slaLabel, type Entry, formatDate, short, type Member, type Task, type Ticket } from "./portfolio";

export function GridTable({ labels, rows, numericSummary = false }: {numericSummary?: boolean; labels: string[]; rows: {id: string | number; open?: () => void; cells: ReactNode[]}[]}) {
  const [size, setSize] = useState(25);
  if (!rows.length) return <Stack role="status" spacing={.75} sx={{ py: 3.5, alignItems: "center", color: "text.secondary", textAlign: "center" }}>
    <SearchOffRounded />
    <Typography variant="body2">Nenhum registro para os filtros selecionados.</Typography>
  </Stack>;
  return <>
    <TableContainer component={Paper} variant="outlined" sx={{ width: "100%", overflowX: "auto", boxShadow: "none", borderRadius: "var(--hub-radius-md)" }}>
      <Table size="small" sx={{ tableLayout: "auto", fontVariantNumeric: "tabular-nums",
        "& th, & td": { whiteSpace: "nowrap", px: 1.5, py: 1.15, wordBreak: "normal", overflowWrap: "normal" },
        "& tr:last-of-type td": { borderBottom: 0 },
        ...(numericSummary && {
          "& tr > :not(:first-of-type)": { textAlign: "center" },
          "& td:first-of-type": { fontWeight: 650, whiteSpace: "normal", minWidth: 150, maxWidth: 265 },
          "& td:not(:first-of-type) .MuiButton-root": { minWidth: 40, py: .25, fontVariantNumeric: "tabular-nums" },
        }),
        "& th": { bgcolor: "action.hover", color: "text.secondary", fontSize: 12, fontWeight: 750 } }}>
        <TableHead><TableRow>{labels.map((l,i) => <TableCell key={i} scope="col">{l}</TableCell>)}</TableRow></TableHead>
        <TableBody>{rows.slice(0, size).map(r => <TableRow hover key={r.id}
          onClick={r.open ? e => { if (!(e.target as Element).closest("button,a,input,[role=button]")) r.open?.(); } : undefined}
          sx={r.open ? { cursor: "pointer" } : r.id === "total" ? { "& td": { bgcolor: "action.selected", fontWeight: 800 } } : undefined}>
          {r.cells.map((cell, i) => <TableCell key={i}>{cell ?? "—"}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </TableContainer>
    {rows.length > size && <Button onClick={() => setSize(n => n + 50)}>Mostrar mais · {size} de {rows.length}</Button>}
  </>;
}
export function TitleCell({ record, select }: {record: Task | Ticket; select: (r: Task | Ticket) => void}) {
  return <Stack sx={{ minWidth: 230, maxWidth: 460 }}>
    <Button size="small" sx={{ px: 0, py: 0, justifyContent: "start", textAlign: "left", textTransform: "none" }} onClick={() => select(record)}>
      <Box component="span" sx={{ whiteSpace: "nowrap", flexShrink: 0 }}>#{record.id}</Box>
      <Typography component="span" variant="inherit" noWrap sx={{ ml: .75, maxWidth: 200 }} title={record.client}>· {short(record.client)}</Typography>
    </Button>
    <Typography component="button" type="button" onClick={()=>select(record)} variant="body2" title={"subject" in record ? record.subject : record.title} sx={{ background:"none",border:0,p:0,color:"inherit",textAlign:"left",cursor:"pointer","&:hover":{textDecoration:"underline"}, whiteSpace: "normal", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
      {"subject" in record ? record.subject : record.title}
    </Typography>
    {"subject" in record && record.createdBy && <Typography variant="caption" color="text.secondary" sx={{whiteSpace:"normal"}}>Aberto por {record.createdBy}{record.matchSource && " · SIAGRI · "+record.matchSource}</Typography>}
  </Stack>;
}
function DetailFieldGrid({fields}:{fields:[string,ReactNode][]}){
  const known=fields.filter(([,v])=>v!=null && v!=="" && v!=="—");
  return known.length?<FieldGrid fields={known}/>:<Typography variant="body2" color="text.secondary">Sem dados adicionais.</Typography>;
}
type Info = Record<string, string|number|boolean|null|undefined>;
type Details = { url?:string; statusHistories?:Info[]; history?:Info[] } & Record<string,unknown>;
const dateTime=(v:unknown)=>typeof v==="string" && v ? new Date(v).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}):null;
const plain=(v:unknown)=>typeof v==="string"?v.replace(/<br\s*\/?>|<\/p>/gi,"\n").replace(/<[^>]*>/g,"").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").trim():null;
const historyNames:Record<string,string>={state:"Status",blockedProcess:"Bloqueio",assignedToName:"Responsável",prioritized:"Priorizada",deliveredVersion:"Versão entregue",registeredVersion:"Versão registrada"};
const shareInfo = (record:Entry): ShareRecord => {
  const ticket = "subject" in record;
  return {
    label: ticket ? "Ticket" : "Tarefa", recordId: record.id,
    title: ticket ? record.subject : record.title, client: record.client, status: ticket ? record.status : record.state,
    path: "/implantacao?"+new URLSearchParams({[ticket ? "ticket" : "task"]:String(record.id),cliente:record.client,fase:record.phase}),
  };
};

function exportSelection(items:Entry[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([workbook([selectionSheet(items)])],{type:"application/vnd.ms-excel;charset=utf-8"}));
  a.download = ("subject" in items[0] ? "atendimentos" : "tarefas")+"-central.xml";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}

export function SelectionDrawer({title, items, close, select, visible, showTable}: {
  visible: boolean; showTable:(items:Entry[])=>void;
  title: string; items: Entry[]; close: () => void; select: (row: Entry) => void;
}) {
  const [filters,setFilters] = useState<TicketDrilldownFilters>({query:"",status:"all"});
  const [sharing,setSharing] = useState<Entry>();
  const [notice,setNotice] = useState("");
  const task = !!items.length && !("subject" in items[0]);
  const phase = items[0]?.phase==="production" ? "Produção" : "Implantação";
  const rows = items.map(item=>({
    id:recordKey(item), movideskId:item.id, client:item.client, owner:item.owner, item,
    ...("subject" in item ? {subject:item.subject,status:item.status,category:item.category,urgency:item.urgency,service:item.squad,active:item.open}
      : {subject:item.title,status:item.state,category:item.type,service:item.version && "Versão "+item.version,active:item.active}),
  }));
  type Row = typeof rows[number];
  const isOpen = (row:Row)=>row.active;
  const matches = (row:Row,term:string)=>matchesRecord(row.item,term);
  const filtered = drilldownRows(rows,filters,isOpen,matches).map(r=>r.item);
  return <DetailDrawer open={visible} onClose={close} title={title} ModalProps={{keepMounted:true}}
    subtitle={(task?"Tarefas":"Atendimentos públicos")+" · "+phase}
    actions={items.length>0 && <>
      <Button size="small" variant="outlined" disabled={!filtered.length} startIcon={<DownloadOutlined/>}
        onClick={()=>exportSelection(filtered)}>Exportar Excel</Button>
      <Button size="small" disabled={!filtered.length} onClick={()=>showTable(filtered)}>
        Ir para {task?"Tarefas":"Atendimentos"}
      </Button>
    </>}>
    <Snackbar open={!!notice} autoHideDuration={3500} onClose={()=>setNotice("")}>
      <Alert severity="success" onClose={()=>setNotice("")}>{notice}</Alert>
    </Snackbar>
    {!items.length ? <Alert severity="info">Nenhum registro para este indicador com os filtros atuais.</Alert> :
      <TicketDrilldownExplorer tickets={rows} taskMode={task} initialVisible={25} clickableRows
        isOpen={isOpen} matches={matches}
        filters={{value:filters,onChange:setFilters}} onSelect={row=>select(row.item)}
        emptyLabel="Nenhum registro encontrado. Confira a busca e o status."
        extra={({item})=><Typography component="div" variant="caption" sx={{mt:.85,color:"text.secondary"}}>
          {[item.created && "Abertura "+formatDate(item.created),item.completed && ("subject" in item?"Solução ":"Conclusão ")+formatDate(item.completed),
            "subject" in item && item.solved && slaLabel(item), "subject" in item && item.solved && ["excluded","unmeasured"].includes(item.sla) && item.slaReason,
            "subject" in item && item.overdue && "Prazo vencido", "subject" in item && !!item.taskLinks.length && "Tarefas "+item.taskLinks.map(l=>"#"+l.id).join(", "),
            "title" in item && item.active && item.blocked && "Bloqueada"].filter(Boolean).join(" · ")}
        </Typography>}
        rowAction={({item})=><Button size="small" startIcon={<ShareOutlined/>} onClick={()=>setSharing(item)}>Compartilhar</Button>}/>}
    {sharing && <ShareRecordDialog record={shareInfo(sharing)} close={()=>setSharing(undefined)}
      sent={name=>{setSharing(undefined);setNotice("Enviado para "+name+".");}}/>}
  </DetailDrawer>;
}

export function RecordDrawer({ record, tickets, tasks, users, select, back }: {
  back?: () => void;
  record: Task | Ticket; tickets: Ticket[]; tasks: Task[]; users: Member[]; select: (r: Task | Ticket | null) => void;
}) {
  const ticket="subject" in record;
  const kind=ticket?"ticket":"task";
  const limited=!ticket && !!record.viaTicket;
  const [sharing,setSharing] = useState(false);
  const [detail,setDetail]=useState<Details>({});
  const [busy,setBusy]=useState(!limited);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const {user}=useAuth();
  const navigate=useNavigate();
  useEffect(()=>{
    if(limited)return;
    const ctrl=new AbortController();
    api.get<Details>("/implementation/details/"+kind+"/"+record.id,{signal:ctrl.signal})
      .then(r=>{if(!ctrl.signal.aborted){setDetail(r.data);setError("");}})
      .catch(e=>{if(!ctrl.signal.aborted)setError(getApiErrorMessage(e,"Detalhes indisponíveis. Atualize a Central."));})
      .finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
    return ()=>ctrl.abort();
  },[record,kind,limited]);
  const field=(key:string)=>detail[key]==null||detail[key]===""?null:String(detail[key]);
  const minutes=(key:string)=>field(key)===null?null:field(key)+" min";
  const label=ticket?"Ticket":"Tarefa";
  const title=ticket?record.subject:record.title;
  const status=ticket?record.status:record.state;
  const version=ticket?[...new Set(record.taskLinks.map(l=>l.version).filter(Boolean))].join(", "):record.version;
  const context=label+" #"+record.id;
  const info=shareInfo(record);
  const hasTaskInfo = ticket || !limited || !!record.owner || record.type !== "Sem tipo" || record.state !== "Sem status";
  const hasDates = ticket || !limited || !!record.created || !!record.completed;
  const origin=ticket?"https://suporte.aliare.co/Ticket/Edit/"+record.id:detail.url;
  const others=ticket?[]:tickets.filter(t=>record.linked.includes(t.id)&&t.client===record.client);
  const summary=[context+" · "+title,record.client,status,record.owner&&"Responsável · "+record.owner,
    "Abertura · "+formatDate(record.created),version&&"Versão · "+version,
    ticket?record.taskLinks.map(l=>"#"+l.id+" · "+l.state).join("\n"):others.map(t=>"#"+t.id+" · "+t.subject).join("\n")].filter(Boolean).join("\n");
  async function copy(value:string,message:string){
    try{await navigator.clipboard.writeText(value);setNotice(message);}catch{setNotice("Não foi possível acessar a área de transferência.");}
  }
  const general=user&&!isImplementationWorkspace(user);
  const history=detail.statusHistories??detail.history??[];
  const wrap={display:"flex",gap:1,flexWrap:"wrap",alignItems:"center"} as const;
  return <DetailDrawer open onClose={()=>select(null)} eyebrow={context} title={title} subtitle={record.client}
    actions={<>
      {back && <Button size="small" startIcon={<ArrowBackRounded/>} onClick={back}>Voltar à lista</Button>}
      {origin&&<Button variant="outlined" size="small" endIcon={<OpenInNewOutlined/>} onClick={()=>window.open(origin,"_blank","noopener,noreferrer")}>Abrir {ticket?"Movidesk":"Azure"}</Button>}
      <Button size="small" variant="contained" startIcon={<ShareOutlined/>} onClick={()=>setSharing(true)}>Compartilhar</Button>
    </>}
    footer={<Box sx={wrap}>
      <Button size="small" startIcon={<ContentCopyOutlined/>} onClick={()=>copy(String(record.id),"Número copiado")}>Copiar ID</Button>
      <Button size="small" startIcon={<LinkRounded/>} onClick={()=>copy(window.location.origin+info.path,"Link copiado")}>Copiar link</Button>
      <Button size="small" onClick={()=>copy(summary,"Resumo copiado")}>Copiar resumo</Button>
      <Typography role="status" variant="caption">{notice}</Typography>
    </Box>}>
    {sharing && <ShareRecordDialog record={info} close={()=>setSharing(false)}
      sent={name=>{setSharing(false);setNotice("Enviado para "+name+".");}}/>}
    <Stack sx={{overflowWrap:"anywhere"}}>
      <Box sx={{...wrap,mb:2}}>
        <Chip size="small" label={status} color={ticket?(record.solved?"success":record.overdue?"error":"info"):(record.blocked?"error":record.completed?"success":"info")}/>
        {ticket&&record.urgency&&<Chip size="small" label={record.urgency} color={record.critical?"error":"default"}/>}
        {!ticket&&record.blocked&&<Chip size="small" label="Bloqueada" color="error"/>}
        {general && <Button size="small" variant="outlined" onClick={()=>navigate("/chat?"+new URLSearchParams({[ticket?"contextTicket":"contextTask"]:String(record.id),contextTitle:title,contextClient:record.client}))}>Abrir sala</Button>}
        {general && (canAccessRoutine(user,"tickets")||canAccessRoutine(user,"corrections")) && <Button size="small" onClick={()=>navigate("/investigacao?q="+record.id)}>Investigar</Button>}
        {general && ticket && canAccessRoutine(user,"tickets") && <Button size="small" onClick={()=>navigate("/investigacao?q="+encodeURIComponent(title)+"&ticket="+record.id)}>Investigar no Mapa</Button>}
        {version && general && canAccessRoutine(user,"versions") && <Button size="small" onClick={()=>navigate("/versoes?search="+encodeURIComponent(version.split(",")[0]))}>Ver versão</Button>}
      </Box>
      <TrackingPanel record={record} editable={user?.role==="ADMIN" || (!!user?.permissions?.includes("implementation-lead") && !user.permissions.includes("implementation-consultant"))}/>
      {(hasDates || version) && <Box sx={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,145px),1fr))",gap:1,mb:2}}>
        {[
          ["Abertura",formatDate(record.created)],
          ticket ? [record.solved?"Solução":"Prazo de solução",record.solved?formatDate(record.completed):dateTime(record.due) || "Sem previsão"]
            : ["Conclusão",formatDate(record.completed)],
          ticket ? ["SLA de solução",record.open ? record.paused?"Pausado":record.overdue?"Vencido":record.due?"Em curso":"Sem prazo" : slaLabel(record)]
            : ["Versão",record.version],
        ].filter(([,value])=>value && value !== "—").map(([name,value])=><Paper key={name} variant="outlined" sx={{p:1.4,borderRadius:2}}>
          <Typography variant="caption" color="text.secondary">{name}</Typography>
          <Typography variant="subtitle2" sx={{fontWeight:800,color:ticket && name==="SLA de solução" && (record.overdue || record.sla==="outside") ? "error.main" : "text.primary"}}>{value || "—"}</Typography>
        </Paper>)}
      </Box>}
      {busy&&<LinearProgress sx={{mb:1.5}}/>}
      {error&&<Alert severity="warning" sx={{mb:1.5}}>{error}</Alert>}
      {limited&&<Alert severity="info" sx={{mb:1.5}}>{record.linkSource==="Movidesk" ? "Vínculo informado no Movidesk. Sem detalhes do Azure disponíveis neste projeto." : "Tarefa compartilhada. Apenas o andamento e os vínculos deste projeto estão disponíveis."}</Alert>}
      <DetailSection title={ticket?"Tarefas vinculadas":"Atendimentos vinculados"}>
        {ticket?record.taskLinks.length?record.taskLinks.map(link=>{
          const task=tasks.find(t=>t.id===link.id && t.client===record.client && t.phase===record.phase);
          return <Paper key={link.id} variant="outlined" sx={{p:1.5,mb:1}}>
            {task?<Button size="small" sx={{textAlign:"left"}} onClick={()=>select(task)}>#{link.id} · {task.title}</Button>:<Typography variant="subtitle2">#{link.id} · {link.type}</Typography>}
            <Typography variant="body2" color={link.blocked?"error.main":"text.primary"}>{[link.source,link.state,link.blocked&&"Bloqueada",link.owner,link.version&&"Versão "+link.version].filter(Boolean).join(" · ")}</Typography>
            {link.changed&&<Typography variant="caption" color="text.secondary">Última alteração · {formatDate(link.changed)}</Typography>}
          </Paper>;
        }):"Sem tarefa vinculada.":others.length?others.map(t=><Button key={t.id} sx={{textAlign:"left"}} onClick={()=>select(t)}>#{t.id} · {t.subject}</Button>):"Sem atendimentos vinculados."}
      </DetailSection>
      {hasTaskInfo && <DetailSection title={ticket?"Atendimento":"Desenvolvimento"}>
        <DetailFieldGrid fields={ticket?[
          ["Responsável",record.owner],["Equipe",record.squad],["Aberto por",field("createdBy")||record.createdBy],["Solicitante",field("contact")],
          ["Protocolo",field("protocol")!==String(record.id)?field("protocol"):null],
          ["Categoria",record.category],["Natureza",record.adjustment??record.taskType],["Setor",record.department],["Origem",field("origin")],
          ["Causa",field("cause")],["Detalhe da causa",field("causeDetail")],
          ["Serviço",[field("serviceFirstLevel"),field("serviceSecondLevel"),field("serviceThirdLevel")].filter(Boolean).join(" › ")||field("service")],
          ["Participantes",users.filter(u=>record.participants.includes(u.id)).map(u=>u.name).join(", ")||"—"],
          ...(record.sourceClient?[["Organização de origem",record.sourceClient],["Vínculo",record.matchSource||"Nome do projeto no título"]] as [string,string][]:[]),
        ]:[
          ["Tipo",record.type],["Responsável",record.owner],["Versão entregue",record.version],["Situação",record.blocked?"Bloqueada":record.active?"Em andamento":record.state],
          ...(!limited?([["Criado por",field("createdByName")],["Última alteração por",field("changedByName")],["Módulo",field("module")],
            ["Processo",field("process")],["Etapa",field("boardColumn")],["Motivo",field("reason")],["Criticidade",field("criticality")],
            ["Priorizada",detail.prioritized==null?null:detail.prioritized?"Sim":"Não"],["Versão registrada",field("registeredVersion")],["Revisão",field("revision")],["Impacto",field("impactScale")],["Tipo de defeito",field("defectType")],["Iteração",field("iterationPath")],
            ["Correção",field("correctionType")],["Origem",field("origin")]] as [string,ReactNode][]):[])
        ]}/>
      </DetailSection>}
      {hasDates && <DetailSection title={ticket?"Prazos e SLA":"Datas"}>
        <DetailFieldGrid fields={ticket?[
          ["Abertura",dateTime(detail.createdDate)??formatDate(record.created)],["Tempo até a solução",record.hours!=null?record.hours.toLocaleString("pt-BR",{maximumFractionDigits:1})+" h":null],["Vencimento",record.solved ? dateTime(record.due) : null],
          ["Critério do SLA", record.solved ? record.slaReason : null],
          ["Tempo parado útil",minutes("stoppedWorkingMinutes")],["Primeira resposta · SLA",field("responseSlaIndicator")],["Perfil",field("slaAgreement")],["Regra aplicada",field("slaAgreementRule")],
          ["Meta de resposta",minutes("slaResponseTimeMinutes")],["Meta de solução",minutes("slaSolutionTimeMinutes")],
          ["Primeira resposta",dateTime(detail.firstResponseDate)],["Prazo da resposta",dateTime(detail.slaResponseDueDate??detail.firstResponseDueDate)],
          ["Resolução",dateTime(detail.resolvedDate)],["Fechamento",dateTime(detail.closedDate)],["Reabertura",dateTime(detail.reopenedDate)],["Cancelamento",dateTime(detail.canceledDate)],
          ["Última ação",dateTime(detail.lastActionDate)],["Atualização",dateTime(detail.lastUpdate??record.lastMovement)]
        ]:[["Criação",dateTime(detail.azureCreatedAt)??formatDate(record.created)],["Conclusão",dateTime(detail.azureClosedAt)??formatDate(record.completed)],
          ["Última mudança",dateTime(detail.azureChangedAt)]]}/>
      </DetailSection>}
      {([["justification","Justificativa"],["description","Descrição"],["workaround","Contorno"],["technicalSolution","Solução técnica"]] as const).map(([key,label])=>
        plain(detail[key])&&<DetailSection key={key} title={label}><Typography variant="body2" sx={{whiteSpace:"pre-wrap"}}>{plain(detail[key])}</Typography></DetailSection>)}
      {!!history.length&&<DetailSection title="Histórico recente">
        {history.map((entry,i)=><Box key={i} sx={{borderLeft:2,borderColor:"divider",pl:1.5,pb:1.25}}>
          <Typography variant="body2">{ticket?entry.status:[historyNames[String(entry.field)],entry.newValue==="true"?"Sim":entry.newValue==="false"?"Não":entry.newValue||"Removido"].join(" · ")}</Typography>
          <Typography variant="caption" color="text.secondary">{[dateTime(entry.changedDate??entry.changedAt),entry.changedByName].filter(Boolean).join(" · ")}</Typography>
        </Box>)}
      </DetailSection>}
      {ticket&&!!record.missing.length&&<Alert severity="warning">Dados a completar · {record.missing.join(", ")}</Alert>}
    </Stack>
  </DetailDrawer>;
}
export function TaskProgress({ ticket, select }: { ticket: Ticket; select: (r: Ticket, taskId:number) => void }) {
  const link = ticket.taskLinks.find(l => l.blocked) ?? ticket.taskLinks.find(l => l.active) ?? ticket.taskLinks[0];
  if (!link) return <Typography variant="body2" color="text.secondary">Sem tarefa</Typography>;
  return <Stack sx={{ alignItems: "start" }} spacing={0.25}>
    <Chip size="small" variant="outlined" onClick={() => select(ticket,link.id)}
      color={link.blocked ? "error" : link.done ? "success" : link.active ? "primary" : "default"}
      label={`#${link.id} · ${link.blocked ? "Bloqueada" : link.state || "Sem status"}${ticket.taskLinks.length > 1 ? " +" + (ticket.taskLinks.length - 1) : ""}`} />
    <Typography variant="caption" color="text.secondary">{[link.source, link.blocked && link.state, link.version].filter(Boolean).join(" · ")}</Typography>
  </Stack>;
}

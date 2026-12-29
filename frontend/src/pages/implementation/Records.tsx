import {scopeOf, taskSla} from "./portfolio";
import { taskDeadline } from "./taskDates";
import { TaskDates, TrackingPanel } from "./Tracking";
import { ShareRecordDialog, type ShareRecord } from "../../components/chat/ShareRecordDialog";
import { drilldownRows } from "../../utils/drilldownRows";
import { TicketDrilldownExplorer, type TicketDrilldownFilters } from "../../components/TicketDrilldownExplorer";
import { selectionSheet, workbook } from "./meeting";
import { api,getApiErrorMessage } from "../../services/api";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { canAccessRoutine,isImplementationWorkspace } from "../../utils/routineAccess";
import { DetailSection,DetailFieldGrid as FieldGrid } from "../../components/DetailPanel";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Box, Button, ButtonBase, IconButton, Menu, MenuItem, Chip, Alert, Snackbar, LinearProgress, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { DownloadOutlined, ArrowBackRounded, MoreHorizRounded, ExpandMoreRounded, ChevronRightRounded, OpenInNewOutlined, ShareOutlined, SearchOffRounded } from "@mui/icons-material";
import { DetailDrawer, DetailDrawerContent, DetailDrawerFrame } from "../../components/DetailDrawer";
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
const historyNames:Record<string,string>={iterationPath:"Escopo de entrega",state:"Status",blockedProcess:"Bloqueio",assignedToName:"Responsável",prioritized:"Priorizada",deliveredVersion:"Versão entregue",registeredVersion:"Versão registrada"};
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
  const [tasksSelected,setTasksSelected] = useState(false);
  const tickets=items.filter(item=>"subject" in item);
  const tasks=items.filter(item=>"title" in item);
  const mixed=tickets.length>0 && tasks.length>0;
  const task=mixed?tasksSelected:tasks.length>0;
  const selection:Entry[]=task?tasks:tickets;
  const phase = items[0]?.phase==="production" ? "Produção" : "Implantação";
  const rows = selection.map(item=>({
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
    {mixed && <Stack direction="row" sx={{gap:1,mb:1.5}}>
      {[false,true].map(isTask=><Chip key={String(isTask)} label={isTask?"Tarefas · "+tasks.length:"Tickets · "+tickets.length}
        color={isTask===task?"primary":"default"} variant={isTask===task?"filled":"outlined"}
        aria-pressed={isTask===task} onClick={()=>{setTasksSelected(isTask);setFilters({query:"",status:"all"});}}/>)}
    </Stack>}
    {!items.length ? <Alert severity="info">Nenhum registro para este indicador com os filtros atuais.</Alert> :
      <TicketDrilldownExplorer key={String(task)} tickets={rows} taskMode={task} initialVisible={25} clickableRows
        isOpen={isOpen} matches={matches}
        filters={{value:filters,onChange:setFilters}} onSelect={row=>select(row.item)}
        emptyLabel="Nenhum registro encontrado. Confira a busca e o status."
        extra={({item})=><Typography component="div" variant="caption" sx={{mt:.85,color:"text.secondary"}}>
          {[item.created && "Abertura "+formatDate(item.created),item.completed && ("subject" in item?"Solução ":"Conclusão ")+formatDate(item.completed),
            "subject" in item && item.solved && slaLabel(item), "subject" in item && item.solved && ["excluded","unmeasured"].includes(item.sla) && item.slaReason,
            "subject" in item && item.open && item.due && (item.paused?"SLA pausado":"SLA "+taskDeadline(item.due,true).time),
            "title" in item && scopeOf(item) && "Previsão de entrega · "+scopeOf(item),
            "title" in item && taskSla(item) && "SLA "+taskDeadline(taskSla(item),item.active).time,
            "title" in item && item.signal?.promise && "Promessa "+formatDate(item.signal.promise),
            "title" in item && item.signal?.agreed && "Combinado "+formatDate(item.signal.agreed),
            "title" in item && item.signal?.lastContact?.next && "Cobrar em "+formatDate(item.signal.lastContact.next),
            "subject" in item && item.overdue && "Prazo vencido", "subject" in item && !!item.taskLinks.length && "Tarefas "+item.taskLinks.map(l=>"#"+l.id).join(", "),
            "title" in item && item.active && item.blocked && "Bloqueada"].filter(Boolean).join(" · ")}
        </Typography>}
        rowAction={({item})=><Button size="small" startIcon={<ShareOutlined/>} onClick={()=>setSharing(item)}>Compartilhar</Button>}/>}
    {sharing && <ShareRecordDialog record={shareInfo(sharing)} close={()=>setSharing(undefined)}
      sent={name=>{setSharing(undefined);setNotice("Enviado para "+name+".");}}/>}
  </DetailDrawer>;
}

type DrawerProps = {
  trail:Entry[]; fromList:boolean; back:()=>void; close:()=>void; select:(record:Entry)=>void;
  tickets:Ticket[]; tasks:Task[]; users:Member[];
};

export function RecordDrawer({trail,fromList,back,close,...props}: DrawerProps) {
  const id = useId();
  const current = trail.length-1;
  return <DetailDrawerFrame open titleId={id+current} onClose={back}>
    {trail.map((record,i)=><RecordPage key={recordKey(record)+("viaTicket" in record ? ":shared" : "")} {...props}
      titleId={id+i} visible={i===current} record={record} previous={trail[i-1]}
      back={i>0 || fromList ? back : undefined} close={close}/>)}
  </DetailDrawerFrame>;
}

function Fold({title,children}:{title:string;children:ReactNode}) {
  return <Box component="details" sx={{borderTop:1,borderColor:"divider","&[open] svg":{transform:"rotate(180deg)"}}}>
    <Box component="summary" sx={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:1,py:1.6,
      fontSize:".9rem",fontWeight:750,cursor:"pointer","&:hover":{color:"primary.main"},"&::-webkit-details-marker":{display:"none"}}}>
      {title}<ExpandMoreRounded color="action" fontSize="small"/>
    </Box>
    <Box sx={{pb:2}}>{children}</Box>
  </Box>;
}

const linkStyle = {
  display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",textAlign:"left",gap:1,alignItems:"center",
  width:"100%",p:1.5,mb:1,border:1,borderColor:"divider",bgcolor:"action.hover",borderRadius:2,
  "&:hover":{borderColor:"primary.main",bgcolor:"action.selected"},
  "&:focus-visible":{outline:"2px solid",outlineColor:"primary.main",outlineOffset:1},
} as const;

function RecordPage({record,visible,previous,titleId,tickets,tasks,users,select,back,close}:
  Omit<DrawerProps,"trail"|"fromList"|"back"> & {record:Entry;visible:boolean;previous?:Entry;titleId:string;back?:()=>void}) {
  const root = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLElement|null>(null);
  const open = (next:Entry,trigger:HTMLElement) => {
    source.current=trigger;
    select(next);
  };
  useLayoutEffect(()=>{
    if (!visible) return;
    const target = source.current?.isConnected ? source.current : root.current?.querySelector<HTMLElement>("h2");
    if (target) {
      target.focus({preventScroll:true});
    }
    source.current=null;
  },[visible]);
  const ticket="subject" in record;
  const kind=ticket?"ticket":"task";
  const limited=!ticket && !!record.viaTicket;
  const [sharing,setSharing] = useState(false);
  const [menu,setMenu]=useState<HTMLElement|null>(null);
  const [detail,setDetail]=useState<Details>({});
  const [busy,setBusy]=useState(!limited);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const {user}=useAuth();
  const navigate=useNavigate();
  useEffect(()=>{
    if(limited || !visible)return;
    const ctrl=new AbortController();
    api.get<Details>("/implementation/details/"+kind+"/"+record.id,{signal:ctrl.signal})
      .then(r=>{if(!ctrl.signal.aborted){setDetail(r.data);setError("");}})
      .catch(e=>{if(!ctrl.signal.aborted)setError(getApiErrorMessage(e,"Detalhes indisponíveis. Atualize a Central."));})
      .finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
    return ()=>ctrl.abort();
  },[record,kind,limited,visible]);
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
  const others=ticket?[]:tickets.filter(t=>record.linked.includes(t.id)&&t.client===record.client&&t.phase===record.phase);
  const summary=[context+" · "+title,record.client,status,record.owner&&"Responsável · "+record.owner,
    "Abertura · "+formatDate(record.created),version&&"Versão · "+version,
    !ticket && scopeOf(record) && "Previsão de entrega · "+scopeOf(record),
    ticket?record.taskLinks.map(l=>["#"+l.id,l.state,scopeOf(l)].filter(Boolean).join(" · ")).join("\n"):others.map(t=>"#"+t.id+" · "+t.subject).join("\n")].filter(Boolean).join("\n");
  async function copy(value:string,message:string){
    try{await navigator.clipboard.writeText(value);setNotice(message);}catch{setNotice("Não foi possível acessar a área de transferência.");}
  }
  const general=user&&!isImplementationWorkspace(user);
  const history=detail.statusHistories??detail.history??[];
  const backLabel = previous ? ("subject" in previous ? "Voltar ao ticket #" : "Voltar à tarefa #")+previous.id : "Voltar à lista";
  const responsible = record.owner || "Sem responsável";
  const opener = ticket && (field("createdBy") || record.createdBy);
  const scopeOnly=ticket && !record.due && (record.taskLinks.some(scopeOf) ||
    !!scopeOf({type:record.category}) || !!scopeOf({type:record.taskType}));
  const summaryFields = [
    ...(!ticket ? [["Responsável",responsible]] : []),
    ["Abertura",formatDate(record.created)],
    ...(ticket ? [
      ...(record.solved ? [["Solução",formatDate(record.completed)]] :
        scopeOnly ? [["Tipo","Evolução"]] : [["Prazo de solução",dateTime(record.due)||"Sem previsão"]]),
      ...(!scopeOnly ? [["SLA de solução",record.open ? record.paused?"Pausado":record.overdue?"Vencido":record.due?"Em curso":"Sem prazo" : slaLabel(record)]] :
        !record.taskLinks.some(scopeOf) ? [["Previsão de entrega","Sem escopo definido"]] : []),
    ] : [["Conclusão",formatDate(record.completed)],["Versão",record.version]]),
  ].filter(([,value])=>value && value!=="—");
  return <Box ref={root} sx={{display:visible?"flex":"none",flexDirection:"column",height:"100%",minHeight:0,
    "& h2[tabindex='-1']:focus":{outline:"none"},
    "& .MuiButton-root.MuiButton-colorPrimary:not(.MuiButton-contained):not(.Mui-disabled), & .MuiSvgIcon-colorPrimary":{color:"var(--hub-action-text)"},
    "& .MuiChip-outlined.MuiChip-colorWarning":{color:"var(--hub-warning)"}}}>
    <DetailDrawerContent titleId={titleId} onClose={close} eyebrow={context} title={title} subtitle={record.client}
      actions={<>
        {back && <Button size="small" sx={{mr:"auto"}} startIcon={<ArrowBackRounded/>} onClick={back}>{backLabel}</Button>}
        {origin && <Button variant="outlined" size="small" endIcon={<OpenInNewOutlined/>} onClick={()=>window.open(origin,"_blank","noopener,noreferrer")}>{ticket?"Movidesk":"Azure"}</Button>}
        <Button size="small" variant="outlined" startIcon={<ShareOutlined/>} onClick={()=>setSharing(true)}>Compartilhar</Button>
        <IconButton size="small" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={!!menu} onClick={e=>setMenu(e.currentTarget)}>
          <MoreHorizRounded/>
        </IconButton>
      </>}>
      <Menu anchorEl={menu} open={!!menu} onClose={()=>setMenu(null)} onClick={()=>setMenu(null)}>
        <MenuItem onClick={()=>copy(String(record.id),"Número copiado")}>Copiar ID</MenuItem>
        <MenuItem onClick={()=>copy(window.location.origin+info.path,"Link copiado")}>Copiar link</MenuItem>
        <MenuItem onClick={()=>copy(summary,"Resumo copiado")}>Copiar resumo</MenuItem>
        {general && <MenuItem onClick={()=>navigate("/chat?"+new URLSearchParams({[ticket?"contextTicket":"contextTask"]:String(record.id),contextTitle:title,contextClient:record.client}))}>Abrir sala</MenuItem>}
        {version && general && canAccessRoutine(user,"versions") && <MenuItem onClick={()=>navigate("/versoes?search="+encodeURIComponent(version.split(",")[0]))}>Ver versão</MenuItem>}
      </Menu>
      <Snackbar open={visible && !!notice} autoHideDuration={2500} message={notice} onClose={()=>setNotice("")}/>
      {sharing && <ShareRecordDialog record={info} close={()=>setSharing(false)}
        sent={name=>{setSharing(false);setNotice("Enviado para "+name+".");}}/>}
      <Stack sx={{overflowWrap:"anywhere"}}>
        <TrackingPanel record={record} visible={visible}
          editable={user?.role==="ADMIN" || (!!user?.permissions?.includes("implementation-lead") && !user.permissions.includes("implementation-consultant"))}
          badges={<>
            <Chip size="small" label={status} color={ticket?(record.solved?"success":record.overdue?"error":"info"):(record.blocked?"error":record.completed?"success":"info")}/>
            {ticket&&record.urgency&&<Chip size="small" label={record.urgency} color={record.critical?"error":"default"}/>}
            {!ticket&&record.blocked&&<Chip size="small" label="Bloqueada" color="error"/>}
            {!ticket&&record.type&&<Chip size="small" label={record.type} variant="outlined"/>}
          </>}>
          {previews=><>
            {ticket && <Box sx={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,155px),1fr))",gap:1.25,mb:1.75}}>
              {[["Responsável",responsible],["Aberto por",opener],["Equipe",ticket && record.squad]].map(([name,value])=>value &&
                <Box key={String(name)}><Typography variant="caption" color="text.secondary">{name}</Typography>
                  <Typography variant="body2" sx={{fontWeight:700}}>{value}</Typography></Box>)}
            </Box>}
            {summaryFields.length>0 && <Box sx={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,138px),1fr))",
              gap:1.25,p:1.5,borderRadius:2,border:1,borderColor:"divider",mb:2.25}}>
              {summaryFields.map(([name,value])=><Box key={name}>
                <Typography variant="caption" color="text.secondary">{name}</Typography>
                <Typography variant="body2" sx={{fontWeight:750,color:ticket && name==="SLA de solução" && (record.overdue || record.sla==="outside") ? "error.main" : "text.primary"}}>{value}</Typography>
              </Box>)}
            </Box>}
            {limited&&<Alert severity="info" sx={{mb:1.5}}>{record.linkSource==="Movidesk" ? "Vínculo informado no Movidesk. Sem detalhes do Azure disponíveis neste projeto." : "Tarefa compartilhada. Apenas o andamento e os vínculos deste projeto estão disponíveis."}</Alert>}
            <DetailSection title={ticket?"Tarefas vinculadas":"Atendimentos vinculados"}>
              {ticket ? record.taskLinks.length ? record.taskLinks.map(link=>{
                const task=tasks.find(t=>t.id===link.id && t.client===record.client && t.phase===record.phase);
                const dates=previews?.find(d=>d.id===link.id);
                return <ButtonBase key={link.id} disabled={!task} sx={linkStyle} onClick={e=>task && open(task,e.currentTarget)}>
                  <Stack sx={{gap:.85,minWidth:0}}>
                    <Stack direction="row" sx={{gap:.75,flexWrap:"wrap",alignItems:"center"}}>
                      <Typography variant="body2" sx={{fontWeight:800,color:"var(--hub-action-text)"}}>#{link.id}</Typography>
                      <Chip size="small" label={link.state||"Sem status"} color={link.done?"success":"default"}/>
                      {link.blocked && <Chip size="small" label="Bloqueada" color="error"/>}
                      {dates?.requested && <Chip size="small" label="Prioridade solicitada" variant="outlined" color="warning"/>}
                    </Stack>
                    <Typography variant="subtitle2" sx={{fontWeight:800,lineHeight:1.35}}>{task && !task.viaTicket ? task.title : link.type || "Andamento da tarefa"}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {[link.owner||"Sem responsável",link.version&&"Versão "+link.version,link.source,link.changed&&"Atualizada em "+formatDate(link.changed)].filter(Boolean).join(" · ")}
                    </Typography>
                    {!dates && scopeOf(link) && <Typography variant="body2">Previsão de entrega · {scopeOf(link)}</Typography>}
                    {dates && <Box sx={{borderTop:1,borderColor:"divider",pt:1,mt:.3}}>
                      <TaskDates dates={{...dates,deliveryScope:dates.deliveryScope??scopeOf(link)}} active={link.active} preview/>
                    </Box>}
                  </Stack>
                  {task && <ChevronRightRounded color="primary"/>}
                </ButtonBase>;
              }) : <Typography variant="body2" color="text.secondary">Sem tarefa vinculada.</Typography> :
              others.length ? others.map(t=><ButtonBase key={t.id} sx={linkStyle} onClick={e=>open(t,e.currentTarget)}>
                <Stack sx={{gap:.5}}>
                  <Typography variant="caption" color="text.secondary">Ticket #{t.id} · {t.status}</Typography>
                  <Typography variant="subtitle2" sx={{fontWeight:750}}>{t.subject}</Typography>
                </Stack>
                <ChevronRightRounded color="primary"/>
              </ButtonBase>) : <Typography variant="body2" color="text.secondary">Sem atendimentos vinculados.</Typography>}
            </DetailSection>
          </>}
        </TrackingPanel>
        {busy&&<LinearProgress sx={{mb:1.5}}/>}
        {error&&<Alert severity="warning" sx={{mb:1.5}}>{error}</Alert>}
      {hasTaskInfo && <Fold title={ticket?"Detalhes do atendimento":"Detalhes do desenvolvimento"}>
        <DetailFieldGrid fields={ticket?[
          ["Solicitante",field("contact")],
          ["Protocolo",field("protocol")!==String(record.id)?field("protocol"):null],
          ["Categoria",record.category],["Natureza",record.adjustment??record.taskType],["Setor",record.department],["Origem",field("origin")],
          ["Causa",field("cause")],["Detalhe da causa",field("causeDetail")],
          ["Serviço",[field("serviceFirstLevel"),field("serviceSecondLevel"),field("serviceThirdLevel")].filter(Boolean).join(" › ")||field("service")],
          ["Participantes",users.filter(u=>record.participants.includes(u.id)).map(u=>u.name).join(", ")||"—"],
          ...(record.sourceClient?[["Organização de origem",record.sourceClient],["Vínculo",record.matchSource||"Nome do projeto no título"]] as [string,string][]:[]),
        ]:[
          ["Versão entregue",record.version],["Situação",record.state],
          ...(!limited?([["Criado por",field("createdByName")],["Última alteração por",field("changedByName")],["Módulo",field("module")],
            ["Processo",field("process")],["Etapa",field("boardColumn")],["Motivo",field("reason")],["Criticidade",field("criticality")],
            ["Priorizada",detail.prioritized==null?null:detail.prioritized?"Sim":"Não"],["Versão registrada",field("registeredVersion")],["Revisão",field("revision")],["Impacto",field("impactScale")],["Tipo de defeito",field("defectType")],["Iteração",field("iterationPath")],
            ["Correção",field("correctionType")],["Origem",field("origin")]] as [string,ReactNode][]):[])
        ]}/>
      </Fold>}
      {hasDates && <Fold title={ticket?"Histórico de prazos e SLA":"Datas e alterações"}>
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
      </Fold>}
      {([["justification","Justificativa"],["description","Descrição"],["workaround","Contorno"],["technicalSolution","Solução técnica"]] as const).map(([key,label])=>
        plain(detail[key])&&<Fold key={key} title={label}><Typography variant="body2" sx={{whiteSpace:"pre-wrap"}}>{plain(detail[key])}</Typography></Fold>)}
      {!!history.length&&<Fold title="Histórico recente">
        {history.map((entry,i)=><Box key={i} sx={{borderLeft:2,borderColor:"divider",pl:1.5,pb:1.25}}>
          <Typography variant="body2">{ticket?entry.status:[historyNames[String(entry.field)],entry.newValue==="true"?"Sim":entry.newValue==="false"?"Não":entry.newValue||"Removido"].join(" · ")}</Typography>
          <Typography variant="caption" color="text.secondary">{[dateTime(entry.changedDate??entry.changedAt),entry.changedByName].filter(Boolean).join(" · ")}</Typography>
        </Box>)}
      </Fold>}
      {ticket&&!!record.missing.length&&<Alert severity="warning">Dados a completar · {record.missing.join(", ")}</Alert>}
    </Stack>
  </DetailDrawerContent>
  </Box>;
}
export function TaskProgress({ ticket, select }: { ticket: Ticket; select: (r: Ticket, taskId:number) => void }) {
  const link = ticket.taskLinks.find(l => l.blocked) ?? ticket.taskLinks.find(l => l.active) ?? ticket.taskLinks[0];
  if (!link) return <Typography variant="body2" color="text.secondary">Sem tarefa</Typography>;
  return <Stack sx={{ alignItems: "start" }} spacing={0.25}>
    <Chip size="small" variant="outlined" onClick={() => select(ticket,link.id)}
      color={link.blocked ? "error" : link.done ? "success" : link.active ? "primary" : "default"}
      label={`#${link.id} · ${link.blocked ? "Bloqueada" : link.state || "Sem status"}${ticket.taskLinks.length > 1 ? " +" + (ticket.taskLinks.length - 1) : ""}`} />
    <Typography variant="caption" color="text.secondary">{[link.source, link.blocked && link.state, scopeOf(link), link.version].filter(Boolean).join(" · ")}</Typography>
  </Stack>;
}

import { useEffect, useRef, useState } from "react";
import { Alert, Avatar, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ListItemButton, TextField, Typography } from "@mui/material";
import { CheckCircleRounded, CloseRounded, SearchRounded, SendRounded } from "@mui/icons-material";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../services/api";

export type ShareRecord = {
  label: string; recordId?: number; title: string; client?: string | null; status?: string | null; path: string;
};
type Person = {id:number; name:string; username:string; role:string};
type Direct = {id:number; name:string; type:string; members?: {user:{id:number}}[]};
const normalize = (value:string) => value.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
const initials = (name:string) => name.trim().split(/\s+/).filter((_,i,n)=>!i || i===n.length-1).map(s=>s[0]).join("").toUpperCase();

export function ShareRecordDialog({record,close,sent}: {
  record: ShareRecord; close:()=>void; sent:(name:string,channelId:number)=>void;
}) {
  const {user} = useAuth();
  const [people,setPeople] = useState<Person[]>([]);
  const [recent,setRecent] = useState<number[]>([]);
  const [loading,setLoading] = useState(true);
  const [retry,setRetry] = useState(0);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [selected,choose] = useState<Person>();
  const [sending,setSending] = useState(false);
  const lock = useRef(false);
  const clientMessageId = useRef<string | undefined>(undefined);
  useEffect(()=>{
    const controller = new AbortController();
    const {signal} = controller;
    setLoading(true);
    setError("");
    api.get<{participants:Person[]}>("/chat/participants",{signal}).then(({data})=>{
      if (!signal.aborted) setPeople(data.participants.filter(p=>p.id!==user?.id));
    }).catch(()=>{ if (!signal.aborted) setError("Não foi possível consultar os destinatários."); })
      .finally(()=>{ if (!signal.aborted) setLoading(false); });
    // A lista de contatos continua disponível mesmo quando o histórico está indisponível.
    api.get<{channels:Direct[]}>("/chat/channels",{signal}).then(({data})=>{
      if (!signal.aborted) setRecent(data.channels.flatMap(c=>{
        if (c.type!=="DIRECT" || c.members?.length!==2 || !c.members.some(m=>m.user.id===user?.id)) return [];
        return c.members.filter(m=>m.user.id!==user?.id).map(m=>m.user.id);
      }));
    }).catch(()=>{ if (!signal.aborted) setRecent([]); });
    return ()=>controller.abort();
  },[user?.id,retry]);

  const term = normalize(query).replace(/^@/,"");
  const matches = people.filter(p=>normalize([p.name,p.username,p.role].join(" ")).includes(term));
  const first = [...new Set(recent)].flatMap(id=>matches.find(p=>p.id===id)??[]).slice(0,4);
  const groups = term ? [{label:"Resultados",rows:matches}] :
    [{label:"Recentes",rows:first},{label:first.length?"Outras pessoas":"Pessoas",rows:matches.filter(p=>!first.includes(p))}];

  async function send() {
    if (!selected || lock.current) return;
    lock.current=true;
    setSending(true);
    setError("");
    try {
      const {data: channel} = await api.post<Direct>("/chat/direct/"+selected.id);
      const content = "[hub-card]"+JSON.stringify({type:record.label,id:record.recordId,title:record.title,
        client:record.client||null,status:record.status||null,path:record.path});
      // Uma nova tentativa após perda da resposta mantém a mesma chave por conversa.
      clientMessageId.current ??= crypto.randomUUID();
      await api.post("/chat/channels/"+channel.id+"/messages",{content,clientMessageId:clientMessageId.current});
      sent(selected.name,channel.id);
    } catch {
      setError("Envio não confirmado. Confira a conversa antes de tentar novamente.");
      lock.current=false;
      setSending(false);
    }
  }

  return <Dialog open maxWidth={false} onClose={sending ? undefined : close} aria-labelledby="share-record-title"
    slotProps={{paper:{sx:{m:1.5,width:500,maxWidth:"calc(100vw - 24px)",maxHeight:"min(680px, calc(100dvh - 32px))",borderRadius:3,overflow:"hidden"}}}}>
    <DialogTitle id="share-record-title" sx={{display:"flex",alignItems:"center",justifyContent:"space-between",fontWeight:850,py:1.25}}>
      Compartilhar no chat
      <IconButton size="small" onClick={close} disabled={sending} aria-label="Fechar compartilhamento"><CloseRounded/></IconButton>
    </DialogTitle>
    <DialogContent sx={{display:"flex",flexDirection:"column",gap:1.25,minHeight:0,pb:1}}>
      <Box sx={{border:"1px solid",borderColor:"divider",borderRadius:2,bgcolor:"action.hover",px:1.5,py:1.1}}>
        <Typography variant="caption" color="primary" noWrap component="div" sx={{fontWeight:800}}>
          {record.label}{record.recordId ? " #"+record.recordId : ""}{record.client && " · "+record.client}
        </Typography>
        <Typography variant="body2" title={record.title} sx={{fontWeight:700,overflowWrap:"anywhere",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{record.title}</Typography>
      </Box>
      <TextField autoFocus size="small" fullWidth disabled={sending} placeholder="Buscar por nome ou usuário" value={query}
        onChange={e=>{setQuery(e.target.value);choose(undefined);}}
        slotProps={{htmlInput:{"aria-label":"Buscar pessoa para compartilhar"},input:{startAdornment:<SearchRounded color="action" sx={{mr:1}}/>}}}/>
      <Box key={term} sx={{minHeight:74,maxHeight:310,overflowY:"auto",overscrollBehavior:"contain",pr:.5}}>
        {loading ? <Box sx={{textAlign:"center",p:2}}><CircularProgress size={24} aria-label="Buscando pessoas"/></Box> :
          groups.map(({label,rows})=>rows.length>0 && <Box key={label}>
            <Typography color="text.secondary" variant="overline" sx={{fontWeight:800,px:1}}>{label}</Typography>
            {rows.map(person=>{
              const active = selected?.id===person.id;
              return <ListItemButton key={person.id} disabled={sending} selected={active} aria-pressed={active}
                onClick={()=>choose(person)} sx={{px:1,py:.8,borderRadius:1.5,gap:1.25}}>
                <Avatar sx={{width:34,height:34,fontSize:13,bgcolor:active?"primary.main":"action.selected",color:active?"primary.contrastText":"text.primary"}}>{initials(person.name)}</Avatar>
                <Box sx={{minWidth:0,flex:1}}>
                  <Typography noWrap variant="body2" sx={{fontWeight:700}}>{person.name}</Typography>
                  <Typography noWrap variant="caption" color="text.secondary" component="div">@{person.username} · {person.role}</Typography>
                </Box>
                {active && <CheckCircleRounded color="primary" fontSize="small"/>}
              </ListItemButton>;
            })}
          </Box>)}
        {!loading&&!error&&!matches.length && <Typography variant="body2" color="text.secondary" sx={{p:2,textAlign:"center"}}>Nenhuma pessoa encontrada.</Typography>}
      </Box>
      {error && <Alert severity="error" action={!people.length?<Button onClick={()=>setRetry(n=>n+1)}>Tentar novamente</Button>:undefined}>{error}</Alert>}
    </DialogContent>
    <DialogActions sx={{px:2.5,py:1.5,borderTop:1,borderColor:"divider",flexWrap:"wrap",gap:1}}>
      <Typography noWrap variant="body2" color="text.secondary" sx={{minWidth:90,flex:1}} title={selected?.name}>
        {selected ? "Para "+selected.name : "Selecione uma pessoa"}
      </Typography>
      <Button disabled={sending} onClick={close}>Cancelar</Button>
      <Button disabled={!selected||sending} variant="contained" startIcon={<SendRounded/>} onClick={()=>void send()}>{sending?"Enviando…":"Enviar"}</Button>
    </DialogActions>
  </Dialog>;
}

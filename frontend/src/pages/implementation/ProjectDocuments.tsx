import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Chip, LinearProgress, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { AttachFileRounded, DownloadOutlined, UploadFileRounded } from "@mui/icons-material";
import { api, getApiErrorMessage } from "../../services/api";
import { phases } from "./journey";

type DocumentRow = {
  id: string; title: string; phase: string; version: number; filename: string; size: number; createdAt: string; uploadedBy: number;
};
type Props = { client: string; initial: string; onUploaded:()=>void; person:(id:number)=>string; busy:boolean; setBusy:(v:boolean)=>void };
const path = "/implementation/documents";
const row = {display:"flex",flexWrap:"wrap",alignItems:"center",gap:1.25} as const;
export function ProjectDocuments({client,initial,onUploaded,person,busy,setBusy}:Props) {
  const [items,setItems]=useState<DocumentRow[]>([]);
  const [phase,setPhase]=useState(initial || "Contrato");
  const [title,setTitle]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [retry,reload]=useState(0);
  const [loading,setLoading]=useState(true);
  const [failed,setFailed]=useState(false);
  const [all,showAll]=useState(!initial);
  const picker=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);
    setFailed(false);
    api.get<DocumentRow[]>(path,{params:{client},signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setItems(r.data);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[client,retry]);
  const current=items.find(d=>d.phase===phase && d.title===title.trim().normalize("NFC"));
  function select(value:File|null) {
    setError(""); setNotice("");
    if(value && (!/\.(pdf|docx|pptx|xlsx|jpe?g|png)$/i.test(value.name) || !value.size || value.size>10*1024*1024)){
      setError("Selecione um arquivo compatível, não vazio, de até 10 MB."); setFile(null);return;
    }
    setFile(value);
    if(value && !title.trim())setTitle(value.name.replace(/\.[^.]+$/,"").slice(0,120));
  }
  async function upload(){
    if(!file || !phase || !title.trim())return;
    setBusy(true);setError("");setNotice("");
    try{
      const form=new FormData();
      form.append("phase",phase);form.append("title",title.trim());form.append("file",file);
      const {data}=await api.post<DocumentRow>(path,form,{params:{client},timeout:60000});
      setItems(prev=>[data,...prev]);setFile(null);setTitle("");
      onUploaded();setNotice("Documento salvo · "+data.title+" · v"+data.version);
    }catch(e){setError(getApiErrorMessage(e,"Não foi possível enviar o arquivo."));}
    finally{setBusy(false);}
  }
  async function download(doc:DocumentRow){
    setBusy(true);setError("");setNotice("");
    try{
      const res=await api.get<Blob>(path+"/"+doc.id,{params:{client},responseType:"blob",timeout:60000});
      const url=URL.createObjectURL(res.data);
      const a=document.createElement("a");a.href=url;a.download=doc.filename;document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch{setError("Não foi possível baixar esta versão. Atualize a lista e tente novamente.");}
    finally{setBusy(false);}
  }
  const visible=all?items:items.filter(d=>d.phase===phase);
  return <Stack spacing={1.5} sx={{minWidth:0}}>
    <Typography variant="body2" color="text.secondary">Acesso restrito à administração e à liderança de Implantação. O envio é salvo imediatamente.</Typography>
    <Paper variant="outlined" sx={{p:1.75,borderRadius:2}}>
      <Stack spacing={1.5}>
        <Stack spacing={1.25} direction={{xs:"column",sm:"row"}}>
          <TextField select size="small" label="Fase do documento" value={phase} disabled={busy} sx={{minWidth:200}} onChange={e=>setPhase(e.target.value)}>
            {phases.map(v=><MenuItem key={v} value={v}>{v}</MenuItem>)}
          </TextField>
          <TextField size="small" fullWidth label="Título do documento" slotProps={{htmlInput:{maxLength:120}}} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/>
        </Stack>
        <Box sx={row}>
          <input ref={picker} hidden type="file" accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg" onChange={e=>{select(e.target.files?.[0]??null);e.target.value="";}}/>
          <Button variant="outlined" size="small" startIcon={<AttachFileRounded/>} disabled={busy} onClick={()=>picker.current?.click()}>{file?"Trocar arquivo":"Escolher arquivo"}</Button>
          <Typography variant="caption" sx={{flex:"1 1 150px",overflowWrap:"anywhere"}}>{file?.name || "PDF, DOCX, XLSX, PPTX, PNG ou JPG · até 10 MB"}</Typography>
          <Button variant="contained" startIcon={<UploadFileRounded/>} disabled={failed || loading || busy || !phase || !file || !title.trim()} onClick={()=>void upload()}>
            {current?"Enviar nova versão":"Enviar documento"}
          </Button>
        </Box>
        <Typography variant="caption" color="text.secondary">O mesmo título na mesma fase gera uma nova versão e preserva a anterior.</Typography>
      </Stack>
    </Paper>
    {(busy || loading) && <LinearProgress/>}
    {failed && <Alert severity="error" action={<Button onClick={()=>reload(v=>v+1)}>Tentar novamente</Button>}>Não foi possível carregar os documentos. Verifique se o banco do Hub está atualizado.</Alert>}
    {error && <Alert severity="error">{error}</Alert>}
    {notice && <Alert severity="success">{notice}</Alert>}
    <Box sx={row}>
      <Typography variant="subtitle2" sx={{mr:"auto"}}>Arquivos do projeto · {visible.length}</Typography>
      <Chip size="small" label="Todas as fases" clickable color={all?"primary":"default"} onClick={()=>showAll(true)}/>
      <Chip size="small" label={phase || "Fase selecionada"} disabled={!phase} clickable color={!all?"primary":"default"} onClick={()=>showAll(false)}/>
      <Button size="small" disabled={loading || busy} onClick={()=>reload(v=>v+1)}>Atualizar</Button>
    </Box>
    {!visible.length && !loading && !failed && <Typography color="text.secondary" variant="body2">Nenhum arquivo nesta seleção.</Typography>}
    {visible.map(doc=><Box key={doc.id} sx={{...row,borderTop:1,borderColor:"divider",pt:1.25}}>
      <Box sx={{flex:"1 1 235px",overflowWrap:"anywhere"}}>
        <Typography variant="subtitle2">{doc.title} · v{doc.version}</Typography>
        <Typography variant="body2">{doc.phase} · {doc.filename} · {Math.ceil(doc.size/1024)} KB</Typography>
        <Typography variant="caption" color="text.secondary">{person(doc.uploadedBy)} · {new Date(doc.createdAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</Typography>
      </Box>
      <Button size="small" startIcon={<DownloadOutlined/>} disabled={busy} onClick={()=>void download(doc)}>Baixar</Button>
    </Box>)}
  </Stack>;
}

import { useEffect, useRef, useState } from "react";
import { Autocomplete, Box, CircularProgress, TextField, Typography } from "@mui/material";
import { SearchOutlined } from "@mui/icons-material";
import { useNavigate } from "react-router-dom";
import { api } from "../services/api";

type Hit = { id:string; title:string; subtitle:string; path:string; type:string };

export function ImplementationSearch(){
  const navigate=useNavigate();
  const input=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState("");
  const [items,setItems]=useState<Hit[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    function focus(event:KeyboardEvent){
      if ((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){
        event.preventDefault(); input.current?.focus(); input.current?.select();
      }
    }
    window.addEventListener("keydown",focus);
    return ()=>window.removeEventListener("keydown",focus);
  },[]);
  useEffect(()=>{
    const q=query.trim();
    setItems([]); setError(false); setBusy(q.length>=2);
    if(q.length<2)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const {data}=await api.get<{items:Hit[]}>("/implementation/search",{params:{q},signal:controller.signal});
        if(!controller.signal.aborted)setItems(data.items);
      }catch{ if(!controller.signal.aborted)setError(true); }
      finally{ if(!controller.signal.aborted)setBusy(false); }
    },280);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[query]);
  return <Autocomplete<Hit> options={items} filterOptions={hits=>hits} loading={busy} loadingText="Buscando…"
    noOptionsText={error?"Falha ao buscar. Tente novamente.":query.trim().length<2?"Digite pelo menos dois caracteres":"Nenhum resultado na sua carteira"}
    autoHighlight value={null} inputValue={query} getOptionLabel={item=>item.title} getOptionKey={item=>item.id}
    sx={{flex:"1 1 270px",minWidth:0,maxWidth:{md:530},mx:{md:1}}}
    onInputChange={(_,v,reason)=>setQuery(reason==="input"?v:"")}
    onChange={(_,item)=>{ if(item){setQuery("");navigate(item.path);} }}
    renderOption={({key,...props},item)=><li key={key} {...props}><Box sx={{minWidth:0}}>
      <Typography variant="body2" sx={{fontWeight:750}}>{item.title}</Typography>
      <Typography variant="caption" color="text.secondary">{item.type} · {item.subtitle}</Typography>
    </Box></li>}
    renderInput={params=><TextField {...params} inputRef={input} size="small" placeholder="Cliente, atendimento ou tarefa · Ctrl K"
      slotProps={{...params.slotProps,input:{...params.slotProps.input,startAdornment:busy?<CircularProgress size={16}/>:<SearchOutlined fontSize="small"/>},
        htmlInput:{...params.slotProps.htmlInput,"aria-label":"Buscar na Implantação"}}}/>} />;
}

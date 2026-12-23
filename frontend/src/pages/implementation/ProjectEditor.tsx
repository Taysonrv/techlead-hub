import { useState } from "react";
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import { api, getApiErrorMessage } from "../../services/api";
import { type Member, type Project } from "./portfolio";
import { PhasePlan } from "./PhasePlan";
import { ProjectDocuments } from "./ProjectDocuments";
import { projectJourney, type Journey, type Step } from "./journey";

const stages = ["Não informada", "Contrato", "Handoff", "Kickoff", "Planejamento", "Levantamento", "Parametrização", "Migração de dados", "Treinamento", "Homologação", "Virada", "Acompanhamento", "Transição ao suporte", "Encerrado"];
const blank: Project = { client: "", lead: null, consultants: [], start: "", forecast: "", live: "", stage: stages[0], progress: null, blocker: "", notes: "" };
const grid={display:"grid",gridTemplateColumns:{xs:"minmax(0,1fr)",sm:"repeat(2,minmax(0,1fr))"},gap:1.75};

export function ProjectEditor({ selected, initialRevision, users, admin, canEdit, today, close, saved }: {
  selected: Project | "new"; initialRevision: string; users: Member[]; admin: boolean; canEdit:boolean; today:string;
  close: () => void; saved: () => void;
}) {
  const [original,setOriginal]=useState(selected);
  const [revision,setRevision]=useState(initialRevision);
  const [project,setProject]=useState(selected==="new"?blank:selected);
  const [panel,setPanel]=useState(0);
  const [index,setIndex]=useState(()=>{
    const steps=projectJourney(project).steps;
    const active=steps.findIndex(s=>s.status==="Bloqueada" || s.status==="Em andamento");
    return active>=0 ? active : Math.max(0,steps.findIndex((s,i)=>!s.done && (!project.live || i>8)));
  });
  const [phase,setPhase]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [pendingName,setPendingName]=useState("");
  const journey=projectJourney(project);
  const add=original==="new";
  const fixed=project.client==="COOPERATIVA AGROPECUARIA COMAG - CURITIBA-PR";
  const disabled=!canEdit || busy;
  const update=(patch:Partial<Project>)=>{setProject(current=>({...current,...patch}));setNotice("");setError("");};
  const detail=(patch:Partial<Journey>)=>update({journey:{...journey,...patch}});
  const person=(id:number)=>users.find(u=>u.id===id)?.name || "Usuário #"+id;
  const dirty=project!==(add?blank:original) || !!pendingName.trim();
  function cancel(){
    if(!busy && (!dirty || window.confirm("Descartar alterações não salvas do cadastro? Os documentos já enviados serão mantidos.")))close();
  }
  function changeStep(patch:Partial<Step>){
    const current=journey.steps[index];
    if(current.phase==="Go-live") {
      if(patch.due!==undefined)update({forecast:patch.due});
      if(patch.done!==undefined)update({live:patch.done});
    }
    detail({steps:journey.steps.map((s,i)=>i===index?{...s,...patch}:s)});
  }
  function documents(forPhase=""){
    setPhase(forPhase);setPanel(4);setNotice("");
  }
  async function save(attach=false){
    if(disabled)return;
    setError("");
    if(project.start && (project.forecast && project.forecast < project.start || project.live && project.live < project.start)){
      setPanel(3);setError("A previsão e a entrada efetiva devem ser iguais ou posteriores ao início.");return;
    }
    const invalid=journey.steps.findIndex(s =>
      (s.status==="Concluída" && !s.done) || s.done>today ||
      (s.done && ["Handoff","Homologação","Transição ao suporte"].includes(s.phase) && !s.acceptance.trim()) ||
      (s.done && ["Pós-go-live","Transição ao suporte"].includes(s.phase) && (!project.live || s.done < project.live)));
    if(invalid>=0){
      setIndex(invalid);setPanel(2);
      setError("Confira a conclusão e o aceite da fase selecionada. O pós-go-live exige entrada efetiva em produção.");return;
    }
    if(project.live!==(add?"":original.live) &&
       !window.confirm("A entrada efetiva muda a classificação dos tickets e tarefas entre Implantação e Produção. Confirmar?"))return;
    const names=Array.from(new Set([...(project.consultantNames??[]),pendingName.trim()].filter(Boolean)));
    const draft={...project,client:project.client.trim(),consultantNames:names,journey:{...journey,history:[]}};
    setBusy(true);
    try{
      const {data}=await api.put<{revision:string;project:Project}>("/implementation/project",{revision,create:add,project:draft});
      setRevision(data.revision);setOriginal(data.project);setProject(data.project);setPendingName("");
      saved();
      if(attach){documents("Contrato");setNotice("Projeto salvo. Selecione o contrato ou escolha outra fase.");}
      else close();
    }catch(e){setError(getApiErrorMessage(e,"Não foi possível salvar a alteração."));}
    finally{setBusy(false);}
  }
  function field(key:Exclude<keyof Journey,"steps"|"history">,label:string,limit=140,lines=1){
    return <TextField label={label} fullWidth size="small" disabled={disabled} value={journey[key]}
      multiline={lines>1} minRows={lines>1?lines:undefined} slotProps={{htmlInput:{maxLength:limit}}}
      onChange={e=>detail({[key]:e.target.value})}/>;
  }
  return <Dialog open fullWidth maxWidth={false} aria-labelledby="project-heading" onClose={cancel}
    slotProps={{paper:{sx:{width:880,m:{xs:1,sm:3},maxWidth:"calc(100vw - 24px)",maxHeight:"min(92dvh,840px)"}}}}>
    <DialogTitle id="project-heading" sx={{pb:1,overflowWrap:"anywhere"}}>
      <Typography component="span" variant="overline" color="primary.main" sx={{display:"block",lineHeight:1.4}}>Projetos · SIMER</Typography>
      {add?"Novo projeto":project.client}
    </DialogTitle>
    <Tabs value={panel} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="Ficha do projeto"
      sx={{px:{xs:.5,sm:2},"& .MuiTab-root":{px:1.5,minWidth:0}}} onChange={(_,v)=>v===4?documents():setPanel(v)}>
      {["Cadastro","Equipe","Cronograma","Acompanhamento","Documentos","Histórico"].map((name,i)=>
        i===4 && !canEdit?null:<Tab key={name} label={name} disabled={busy} value={i}/>)}
    </Tabs>
    <DialogContent key={panel} dividers sx={{minHeight:"min(400px,45dvh)",p:{xs:1.75,sm:2.5}}}>
      {notice && <Alert severity="success" sx={{mb:1.5}}>{notice}</Alert>}
      {panel===0 && <Stack spacing={1.75}>
        <TextField required disabled={!add || disabled} size="small" label="Organização no Movidesk" value={project.client}
          helperText={add?"Use o nome exato para vincular os atendimentos na próxima sincronização.":"O vínculo com o Movidesk é permanente."}
          slotProps={{htmlInput:{maxLength:200}}} onChange={e=>update({client:e.target.value})}/>
        <Box sx={grid}>
          {field("name","Nome do projeto")}{field("contract","Número do contrato",100)}
          {field("sponsor","Patrocinador do projeto")}{field("contact","Responsável no cliente")}
          {field("email","E-mail de contato",254)}{field("phone","Telefone",40)}
        </Box>
        {field("modules","Módulos contratados",500)}
        {field("scope","Escopo e critérios de aceite",2000,3)}
        {field("dependencies","Dependências e restrições",1000,2)}
      </Stack>}
      {panel===1 && <Stack spacing={2}>
          {admin && <>
            {project.pending !== undefined && !project.live && <TextField disabled={disabled} select label="Participação na carteira" value={project.pending ? "pending" : "active"}
              onChange={e => update({ pending: e.target.value === "pending" })}>
              <MenuItem value="pending">A confirmar · consulta individual</MenuItem>
              <MenuItem value="active">Incluir na carteira ativa</MenuItem>
            </TextField>}
            <TextField disabled={disabled} select label="Líder do projeto" value={project.lead ?? ""} onChange={e => update({ lead: Number(e.target.value) || null })}>
              <MenuItem value="">Sem vínculo</MenuItem>
              {users.map(u => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
            </TextField>
          </>}
          {!admin && <Typography variant="body2">Liderança · {project.lead ? person(project.lead) : add ? "Sua conta" : "Sem vínculo"}</Typography>}
          <Autocomplete disabled={disabled} multiple options={users.filter(u=>admin || u.assignable || project.consultants.includes(u.id))} getOptionKey={u => u.id} isOptionEqualToValue={(a,b)=>a.id===b.id} getOptionLabel={u => u.name}
              value={users.filter(u => project.consultants.includes(u.id))}
              onChange={(_, items) => update({ consultants: [...items.map(u => u.id),...project.consultants.filter(id=>!users.some(u=>u.id===id))] })}
              renderInput={params => <TextField {...params} label="Consultores com conta no Hub" helperText="O vínculo libera este projeto para usuários com perfil de consultor." />} />
          <Autocomplete disabled={disabled} multiple freeSolo options={users.map(u=>u.movideskOwnerName||u.name).filter((name,i,all)=>all.indexOf(name)===i)}
            value={project.consultantNames??[]} inputValue={pendingName}
            onInputChange={(_,v,reason)=>{if(reason==="input" || reason==="clear")setPendingName(v);}}
            onChange={(_,v)=>{update({consultantNames:v});setPendingName("");}}
            renderInput={params=><TextField {...params} label="Consultores pelo nome no Movidesk"
              helperText="Digite o nome completo e pressione Enter. Esses nomes identificam autores e participantes sem conceder acesso."/>}/>

      </Stack>}
      {panel===2 && <PhasePlan steps={journey.steps} today={today} index={index} select={setIndex} change={changeStep}
        admin={admin} disabled={disabled} fixed={fixed} documents={canEdit && !add?()=>documents(journey.steps[index].phase):undefined}/>}
      {panel===3 && <Stack spacing={2}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <TextField disabled={disabled} fullWidth select label="Etapa" value={project.stage} onChange={e => update({ stage: e.target.value })}>
              {stages.map(stage => <MenuItem key={stage} value={stage}>{stage==="Virada"?"Go-live":stage==="Acompanhamento"?"Pós-go-live":stage}</MenuItem>)}
            </TextField>
            <TextField disabled={disabled} fullWidth label="Progresso informado (%)" type="number" value={project.progress ?? ""} slotProps={{ htmlInput: { min: 0, max: 100 } }}
              onChange={e => update({ progress: e.target.value === "" ? null : Number(e.target.value) })} />
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            {(["start", "forecast", "live"] as const).map((key, i) => <TextField key={key} type="date" fullWidth
              label={["Início", "Previsão", "Entrada efetiva"][i]} slotProps={{ inputLabel: { shrink: true } }}
              disabled={disabled || (key === "live" && (!admin || fixed))}
              value={project[key]} onChange={e => update({ [key]: e.target.value })} />)}
          </Stack>
          <TextField disabled={disabled} label="Impedimento atual" multiline minRows={2} value={project.blocker} onChange={e => update({ blocker: e.target.value })}
            helperText="Enquanto preenchido, sinaliza risco no projeto em implantação." slotProps={{ htmlInput: { maxLength: 500 } }} />
          <TextField disabled={disabled} label="Observações e próximos passos" multiline minRows={3} value={project.notes}
            onChange={e => update({ notes: e.target.value })} slotProps={{ htmlInput: { maxLength: 1500 } }} />
        <Typography variant="caption" color="text.secondary">O progresso é a estimativa da liderança. As fases têm pesos diferentes. A data de início delimita a consulta aos atendimentos.</Typography>
      </Stack>}
      {panel===4 && canEdit && (add ? <Alert severity="info">Preencha a organização e use “Salvar e anexar” para vincular o documento ao novo projeto.</Alert> :
        <ProjectDocuments client={project.client} initial={phase} onUploaded={()=>setNotice("")} person={person} busy={busy} setBusy={setBusy}/>)}
      {panel===5 && <Stack spacing={1.5}>
        <Typography variant="body2" color="text.secondary">Últimas 100 alterações do cadastro e das fases · horário de Brasília</Typography>
        {!journey.history.length && <Typography variant="body2">Nenhuma alteração registrada desde a inclusão do histórico.</Typography>}
        {journey.history.map((entry,i)=><Box key={entry.at+i} sx={{pl:2,borderLeft:3,borderColor:"primary.main"}}>
          <Typography variant="subtitle2">{person(entry.by)} · {new Date(entry.at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})}</Typography>
          {entry.changes.map(text=><Typography key={text} variant="body2">{text}</Typography>)}
        </Box>)}
      </Stack>}
    </DialogContent>
    {error && <Alert severity="error" onClose={()=>setError("")}>{error}</Alert>}
    <DialogActions sx={{flexWrap:"wrap",gap:1,p:1.75}}>
      <Button disabled={busy} onClick={cancel}>{dirty?"Cancelar":"Fechar"}</Button>
      {canEdit && add && <Button variant="outlined" disabled={busy || !project.client.trim()} onClick={()=>void save(true)}>Salvar e anexar</Button>}
      {canEdit && <Button variant="contained" disabled={busy || !project.client.trim() || !dirty} onClick={()=>void save()}>Salvar projeto</Button>}
    </DialogActions>
  </Dialog>;
}

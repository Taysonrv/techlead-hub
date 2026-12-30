import { ImplementationTeams } from "./ImplementationTeams";
import { useEffect, useState } from "react";
import { Alert, Autocomplete, Box, Button, Checkbox, Chip, FormControlLabel, LinearProgress, Paper, Stack, Switch, TextField, Typography } from "@mui/material";
import { NotificationsOutlined, GroupsOutlined, TuneOutlined, SaveOutlined } from "@mui/icons-material";
import { ExecutiveSection } from "../../components/ExecutiveSection";
import { api, getApiErrorMessage } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { canConfigureImplementation } from "../../utils/routineAccess";
import { readRoster, type Recipient, type RosterEntry } from "./portfolio";
import type { Rules } from "./monitoring";

const limits: Record<keyof Rules,string> = {
  idleHours: "Sem movimento (h)", slaHours: "Antecedência do SLA (h)", criticalDays: "Virada crítica (dias)",
  impactWeight:"Peso por crítico ou bloqueio", deadlineWeight:"Peso por atraso", dependencyWeight:"Peso por dependência",
  criticalScore:"Pontos para risco crítico", warningDays: "Atenção à virada (dias)", staleMinutes: "Defasagem da fonte (min)",
};

const topicsLabels = {
  operation: "Atendimentos, prazos e riscos do projeto", updated: "Tarefas criadas ou atualizadas",
  completed: "Tarefas concluídas", versions: "Versões geradas",
};
type SettingsData = {
  revision: string; planRevision: string; projects: {client:string}[]; rules: Rules;
  teams: string[]; roster: RosterEntry[]; recipients: Recipient[]; enabled: boolean;
  recipientId: number | null; topics: Record<keyof typeof topicsLabels, boolean>;
};
const endpoint = "/implementation/settings";

export default function ImplementationSettings() {
  const { user } = useAuth();
  const allowed = canConfigureImplementation(user);
  const [data,setData] = useState<SettingsData>();
  const [error,setError] = useState("");
  const [success,setSuccess] = useState(false);
  const [version,reload] = useState(0);
  useEffect(()=>{
    if (!allowed) return;
    const controller = new AbortController();
    setError("");
    setData(undefined);
    api.get<SettingsData>(endpoint,{signal:controller.signal})
      .then(r=>{ if (!controller.signal.aborted) setData(r.data); })
      .catch(e=>{ if (!controller.signal.aborted) setError(getApiErrorMessage(e,"Falha ao consultar a Central.")); });
    return ()=>controller.abort();
  },[allowed,user?.id,version]);
  if (!allowed) return null;
  if (error) return <Alert severity="error" action={<Button onClick={()=>reload(v=>v+1)}>Recarregar</Button>}>{error}</Alert>;
  if (!data) return <LinearProgress aria-label="Carregando configurações da Central" />;
  return <SettingsForm data={data} success={success} reload={saved=>{
    setSuccess(saved);
    reload(v=>v+1);
  }} />;
}

function SettingsForm({data,success,reload}: {data:SettingsData; success:boolean; reload:(saved:boolean)=>void}) {
  const { isAdmin } = useAuth();
  const { recipients } = data;
  const [enabled,setEnabled] = useState(data.enabled);
  const [topics,setTopics] = useState(data.topics);
  const [recipientId,setRecipientId] = useState(data.recipientId ?? 0);
  const [confirmed,setConfirmed] = useState(false);
  const [rules,setRules] = useState(data.rules);
  const [search,setSearch] = useState("");
  const [roster,setRoster] = useState(data.roster);
  const [teams,setTeams] = useState(data.teams.join("\n"));
  const [busy,setBusy] = useState(false);
  const dirty = enabled !== data.enabled || (recipientId || null) !== data.recipientId || teams !== data.teams.join("\n")
    || topics !== data.topics || rules !== data.rules || roster !== data.roster;
  const [error,setError] = useState("");
  const target = recipients.find(r=>r.id===recipientId);
  const needsGrant = enabled && isAdmin && !!target && !target.lead;
  const ruleKeys = Object.keys(limits) as (keyof Rules)[];
  const max = (k:keyof Rules) => k.endsWith("Days") ? 90 : k==="staleMinutes" ? 1440 : 720;
  const invalidRule = (k:keyof Rules) => !Number.isInteger(rules[k]) || rules[k]<1 || rules[k]>max(k);
  const invalid = rules.criticalDays > rules.warningDays ? "A janela crítica deve ser menor ou igual à de atenção." :
    ruleKeys.some(invalidRule) ? "Confira os limites de acompanhamento." :
    enabled && !target ? "Selecione a liderança que receberá os alertas." :
    needsGrant && !confirmed ? "Confirme a troca de perfil ou selecione outra conta." :
    enabled && !Object.values(topics).some(Boolean) ? "Escolha pelo menos um tipo de alerta ou desative as notificações." : "";
  async function save() {
    if (busy || invalid) return;
    setBusy(true);
    try {
      await api.put(endpoint, {
        revision:data.revision,planRevision:data.planRevision,rules,enabled,topics,roster,
        teams:teams.split("\n").map(t=>t.trim()).filter(Boolean),
        recipientId:enabled ? recipientId : data.recipientId,
        ...(needsGrant && confirmed && target ? {enableLead:{id:target.id,version:target.version}} : {}),
      });
      window.dispatchEvent(new Event("hub:implementation-refresh"));
      reload(true);
    } catch(e) {
      setError(getApiErrorMessage(e,"Não foi possível salvar as configurações."));
      setBusy(false);
    }
  }
  return <Stack spacing={2} sx={{width:"100%",minWidth:0}} aria-busy={busy}>
    {success && !dirty && <Alert severity="success">Configurações da Central de Implantação salvas.</Alert>}
    <ExecutiveSection compact title="Notificações da Implantação" icon={<NotificationsOutlined/>}
      subtitle="Os avisos desta carteira são exclusivos da liderança selecionada."
      action={<Chip label={enabled?"Ativadas":"Desativadas"} size="small" color={enabled?"success":"default"}/>}>
      <Stack spacing={1.75}>
        <FormControlLabel control={<Switch checked={enabled} onChange={(_,on)=>{
          setEnabled(on); setConfirmed(false); if(!on) setRecipientId(data.recipientId??0);
        }}/>} label="Habilitar notificações"/>
          <Autocomplete size="small" options={recipients} disabled={!enabled || busy} value={target??null}
            getOptionKey={u=>u.id} getOptionLabel={u=>[u.name,u.email].filter(Boolean).join(" · ")}
            isOptionEqualToValue={(a,b)=>a.id===b.id}
            onChange={(_,u)=>{setRecipientId(u?.id??0);setConfirmed(false);}}
            renderOption={(props,u)=>{const {key,...other}=props;return <li key={key} {...other}>
              <Stack sx={{minWidth:0,overflowWrap:"anywhere"}}><Typography variant="body2" sx={{fontWeight:700}}>{u.name}</Typography>
              <Typography variant="caption">{u.email} · {u.lead?"Liderança de Implantação":"Requer troca de perfil"}</Typography></Stack>
            </li>;}}
            renderInput={params=><TextField {...params} label="Destinatário exclusivo dos alertas"
              placeholder="Pesquise por nome ou e-mail" helperText="Apenas uma liderança ativa e aprovada recebe os avisos."/>}/>

        {enabled && !recipients.length && <Alert severity="info">Peça ao administrador para cadastrar ou aprovar uma liderança de Implantação.</Alert>}
        {enabled && !!recipientId && !target && <Alert severity="warning">Destinatário indisponível. Selecione outra liderança ou desative as notificações.</Alert>}
          {needsGrant && <Alert severity="warning">
            A área atual de {target?.name} será substituída pela liderança de toda a carteira de Implantação SIMER.
            O acesso às rotinas gerais será removido. Acesso a produção e conhecimento será mantido se já autorizado.
            <FormControlLabel sx={{display:"flex"}} control={<Checkbox checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>}
              label="Confirmo a troca de perfil e o recebimento exclusivo de alertas"/>
          </Alert>}

        {enabled ? <>
          <Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr",md:"1fr 1fr"},columnGap:2}}>
            {(Object.keys(topicsLabels) as (keyof typeof topicsLabels)[]).map(k=>
              <FormControlLabel key={k} control={<Switch size="small" checked={topics[k]}
                onChange={(_,on)=>setTopics({...topics,[k]:on})}/>} label={topicsLabels[k]} sx={{minHeight:38,ml:0,gap:.5}}/>)}
          </Box>
          <Typography variant="caption" color="text.secondary">As preferências pessoais da liderança também se aplicam. Som e avisos do desktop ficam no sino de notificações.</Typography>
        </> : <Typography variant="body2" color="text.secondary">Ao reativar, a Central retoma os avisos a partir daquele momento e mantém o destinatário salvo.</Typography>}
      </Stack>
    </ExecutiveSection>
    <ImplementationTeams />
    <ExecutiveSection compact title="Critérios de acompanhamento" icon={<TuneOutlined/>}
      subtitle="A pontuação soma os pesos de cada ocorrência. Fase bloqueada, virada atrasada ou na janela crítica com pendências continuam críticas independentemente dos pesos.">
      <Box sx={{display:"flex",flexWrap:"wrap",gap:1.5,pt:1}}>
        {ruleKeys.map(k=><TextField key={k} sx={{flex:"1 1 182px",minWidth:0}} label={limits[k]} size="small" type="number" value={rules[k] || ""}
          slotProps={{htmlInput:{min:1,max:max(k)}}} error={invalidRule(k)}
          helperText={invalidRule(k) ? "Digite um número inteiro de 1 a "+max(k) : undefined}
          onChange={e=>setRules({...rules,[k]:Number(e.target.value)})} />)}
      </Box>
    </ExecutiveSection>
    <ExecutiveSection compact title="Equipes e consultores" icon={<GroupsOutlined/>} subtitle="Mapeamento dos responsáveis e do histórico de atendimento no Movidesk.">
      <Stack spacing={2}>
          <Box sx={{display:"flex",gap:1,alignItems:"center",flexWrap:"wrap",mb:1}}>
          <Typography variant="subtitle2" sx={{mr:"auto"}}>Consultores · {roster?.length??0}</Typography>
          {!!roster.length && <TextField size="small" label="Buscar consultor" value={search} onChange={e=>setSearch(e.target.value)}/>}
          <Button size="small" component="label" variant="outlined">Importar JSON
            <input hidden type="file" accept=".json" onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                if (file.size > 200000) throw new Error("Arquivo de equipe muito grande.");
                const next = readRoster(await file.text(), data.projects);
                if (!roster?.length || window.confirm("Substituir a lista de indicadores ao salvar? Os acessos serão preservados.")) setRoster(next);
                setError("");
              } catch (ex) { setError(ex instanceof Error ? ex.message : "Confira o arquivo da equipe."); }
            }} />
          </Button></Box>
          <Typography variant="caption" color="text.secondary">A autoria usa o e-mail cadastrado e os nomes do consultor no Hub e no Movidesk. Se não houver e-mail, informe o nome exato usado no Movidesk. As permissões ficam em Projetos.</Typography>
          {!!roster?.length && <>
            <Box sx={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,310px),1fr))",gap:2,rowGap:2.25}}>
            {roster.map((r,i)=>[r.email,r.owner,r.name,r.client].join(" ").toLowerCase().includes(search.trim().toLowerCase()) &&
              <TextField key={r.email||r.name} size="small" label={r.name} placeholder="Nome no Movidesk" slotProps={{inputLabel:{shrink:true}}}
                value={r.owner} onChange={e=>setRoster(roster.map((item,j)=>i===j?{...item,owner:e.target.value}:item))}
                helperText={[r.email,r.client||"Carteira",r.goLive&&"Virada"].filter(Boolean).join(" · ")} />)}
            </Box>
          </>}
          <TextField label="Nomes das equipes no Movidesk" multiline minRows={2} maxRows={5} value={teams}
          helperText="Um nome exato por linha. A equipe atual e o histórico de responsáveis serão considerados."
          onChange={e => setTeams(e.target.value)} />
      </Stack>
    </ExecutiveSection>
    <Paper variant="outlined" sx={{position:"sticky",bottom:8,zIndex:2,p:1.5,borderRadius:2}}>
      {error && <Alert severity="error" sx={{mb:1}}>{error}</Alert>}
      <Box sx={{display:"flex",alignItems:"center",flexWrap:"wrap",gap:1}}>
        <Typography variant="body2" color="warning.main" role="status" sx={{mr:"auto"}}>{invalid}</Typography>
        <Button disabled={busy} onClick={()=>{
          if (!dirty || window.confirm("Descartar as alterações locais e recarregar as configurações?")) reload(false);
        }}>Recarregar</Button>
        <Button variant="contained" startIcon={<SaveOutlined/>} disabled={busy || !!invalid || (!dirty && !needsGrant)} onClick={()=>void save()}>
          {busy ? "Salvando…" : "Salvar configurações"}
        </Button>
      </Box>
    </Paper>
  </Stack>;
}

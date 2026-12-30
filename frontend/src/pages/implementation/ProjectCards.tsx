import type { ReactNode } from "react";
import { cardSurface } from "../../theme/layoutTokens";
import { HubCardHeader } from "../../components/HubCardHeader";
import { Box, Button, Chip, LinearProgress, Paper, Tooltip, Typography } from "@mui/material";
import { ArrowForwardRounded, EventOutlined } from "@mui/icons-material";
import { formatDate, short, type Project, type Explore } from "./portfolio";
import { projectJourney, journeyStats } from "./journey";
import type { Report } from "./monitoring";

type Props = {
  extra?: (p:Project)=>ReactNode;
  projects: Report["projects"]; today: string; canEdit: boolean; canView: boolean;
  plan?: (client:string)=>void; stabilize?: (client:string)=>void;
  edit: (project: Project) => void; explore: Explore; inspect: (client: string) => void; name: (id: number) => string;
};
const row = {display:"flex", alignItems:"center", gap:1, flexWrap:"wrap"} as const;

export function ProjectCards({ extra, projects, today, canEdit, canView, plan, stabilize, edit, explore, inspect, name }: Props) {
  if (!projects.length) return <Typography color="text.secondary">Nenhum projeto corresponde aos filtros.</Typography>;
  return <Box sx={{ display:"grid", "&:has(details[open])":{alignItems:"start"}, gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,375px),1fr))", gap:1.75 }}>
    {projects.map(({p, level, rows, pending, team, reasons}) => {
      const { steps } = projectJourney(p);
      const { next, completed, late, blocked } = journeyStats(steps, today, !!p.live);
      const danger = level === "Crítico";
      const warning = level === "Atenção";
      const accent = danger ? "error" : warning ? "warning" : p.live ? "info" : "primary";
      const title = p.journey?.name || short(p.client);
      return <Paper component="article" key={p.client} variant="outlined" sx={{
        ...cardSurface, containerType:"inline-size", display:"flex", flexDirection:"column", gap:1.5,
        p:"var(--hub-card-pad)", overflowWrap:"anywhere",
        "--card-accent": danger ? "var(--hub-error)" : warning ? "var(--hub-warning)" : p.live ? "var(--hub-cyan)" : "var(--hub-green)",
      }}>
        <HubCardHeader title={title} compact icon={<EventOutlined />}
          subtitle={(title !== p.client ? p.client + " · " : "") + (p.lead ? name(p.lead) || "Líder inativo" : "Sem líder definido")}>
          <Tooltip title={reasons.join(" · ")}><Chip size="small" variant="outlined" color={level==="Sem previsão" || level==="A confirmar" ? "default" : accent} label={level} /></Tooltip>
        </HubCardHeader>
        <Box sx={{...row,justifyContent:"space-between"}}>
          <Typography variant="body2" sx={{fontWeight:750}}>{p.stage === "Não informada" ? "Etapa a definir" : p.stage==="Virada"?"Go-live":p.stage==="Acompanhamento"?"Pós-go-live":p.stage}</Typography>
          <Typography variant="body2">{p.progress == null ? "Sem estimativa" : p.progress+"%"}</Typography>
        </Box>
        {p.progress != null && <LinearProgress color={accent} variant="determinate" value={p.progress} aria-label="Progresso informado" sx={{mt:-.8,height:8,borderRadius:4}}/>}
        <Box sx={{p:1.4, borderRadius:2, bgcolor:"action.hover", flexGrow:1}}>
          <Box sx={row}><EventOutlined color={accent} fontSize="small"/>
            <Typography variant="body2" sx={{fontWeight:750}}>{p.live ? "Go-live realizado" : "Go-live previsto"} · {formatDate(p.live || p.forecast)}</Typography>
          </Box>
          {p.journey && <>
            <Box aria-label={completed+" de "+steps.length+" fases concluídas"} sx={{display:"flex",gap:.45,my:1.25}}>
              {steps.map(s=><Tooltip key={s.phase} title={s.phase+" · "+s.status}>
                <Box sx={{flex:1,height:6,borderRadius:1,bgcolor:s.done?"success.main":s.status==="Bloqueada"?"error.main":s.due && s.due<today?"warning.main":s.status==="Em andamento"?"info.main":"divider"}}/>
              </Tooltip>)}
            </Box>
            <Typography variant="body2">{completed}/{steps.length} fases concluídas{next ? " · "+next.phase+(next.due ? " até "+formatDate(next.due) : "") : ""}</Typography>
            {(late.length>0 || blocked.length>0) && <Typography variant="caption" color={blocked.length?"error.main":"warning.main"}>
              {[blocked.length && ("Bloqueadas · "+blocked.length),late.length && ("Em atraso · "+late.length)].filter(Boolean).join("  /  ")}
            </Typography>}
          </>}
          {!!p.blocker && <Typography variant="body2" color="warning.main" sx={{mt:.75}}>{p.blocker}</Typography>}
          {!p.journey && <Typography variant="caption" color="text.secondary">{p.notes || (p.start ? "Início · "+formatDate(p.start) : "Início a definir")}</Typography>}
        </Box>
        <Typography variant="caption" color="text.secondary">{team.length ? team.join(" · ") : "Sem consultores vinculados"}</Typography>
        {extra?.(p)}
        <Box sx={{...row,borderTop:1,borderColor:"divider",pt:1.25, gap:.5}}>
          <Button size="small" disabled={!rows.length} onClick={()=>inspect(p.client)}>{rows.length} em aberto</Button>
          <Button size="small" disabled={!pending.length} onClick={()=>explore("Tarefas ativas · "+title,pending)}>{pending.length} tarefas ativas</Button>
          {plan && !p.pending && <Button size="small" onClick={()=>plan(p.client)}>Plano de ação</Button>}
          {stabilize && p.live && <Button size="small" onClick={()=>stabilize(p.client)}>Estabilização</Button>}
          {canView && <Button size="small" variant="outlined" sx={{ml:"auto"}} endIcon={<ArrowForwardRounded/>} onClick={()=>edit(p)}>
            {canEdit ? "Gerenciar" : "Ver projeto"}
          </Button>}
        </Box>
      </Paper>;
    })}
  </Box>;
}

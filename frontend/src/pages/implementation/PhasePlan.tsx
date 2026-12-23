import { Box, Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { CheckCircleRounded, RadioButtonUncheckedRounded, ErrorOutlineRounded } from "@mui/icons-material";
import { guidance, journeyStats, type Step } from "./journey";
import { formatDate } from "./portfolio";

type Props = {
  steps: Step[]; today: string; index: number; select: (index:number)=>void;
  change: (patch:Partial<Step>)=>void; admin: boolean; disabled:boolean; fixed:boolean;
  documents?: () => void;
};
export function PhasePlan({steps,today,index,select,change,admin,disabled,fixed,documents}: Props) {
  const s=steps[index];
  const cutover=s.phase==="Go-live";
  const {completed,late,blocked}=journeyStats(steps,today);
  const required=["Handoff","Homologação","Transição ao suporte"].includes(s.phase);
  return <Box sx={{ display:"grid",gridTemplateColumns:{xs:"minmax(0,1fr)",md:"224px minmax(0,1fr)"},gap:2.25 }}>
    <Stack spacing={.35} sx={{minWidth:0}}>
      <Typography variant="subtitle2" sx={{mb:.75}}>Fases concluídas · {completed}/{steps.length}</Typography>
      <TextField select size="small" label="Fase" value={index} onChange={e=>select(Number(e.target.value))} sx={{display:{md:"none"}}}>
        {steps.map((item,i)=><MenuItem key={item.phase} value={i}>{i+1}. {item.phase} · {item.status}</MenuItem>)}
      </TextField>
      {steps.map((item,i)=>{
        const danger=blocked.includes(item);
        const color=danger?"error":late.includes(item)?"warning":item.done?"success":item.status==="Em andamento"?"info":"disabled";
        const Icon=item.done ? CheckCircleRounded : danger || late.includes(item) ? ErrorOutlineRounded : RadioButtonUncheckedRounded;
        return <Button key={item.phase} size="small" aria-pressed={index===i} onClick={()=>select(i)} startIcon={<Icon color={color}/>}
          sx={{display:{xs:"none",md:"flex"},justifyContent:"flex-start",textAlign:"left",fontSize:".86rem",fontWeight:index===i?800:550,
            bgcolor:index===i?"action.selected":"transparent",color:index===i?"primary.main":"text.primary",py:.55, minHeight:33}}>
          {item.phase}
        </Button>;
      })}
    </Stack>
    <Stack spacing={1.7} sx={{minWidth:0}}>
      <Box>
        <Typography variant="overline" color="primary.main">Fase {index+1} de {steps.length}</Typography>
        <Typography variant="h6" sx={{fontWeight:850}}>{s.phase}</Typography>
        <Typography variant="body2" color="text.secondary">{guidance[index]}</Typography>
        {late.includes(s) && <Typography variant="caption" color="warning.main">Prazo vencido em {formatDate(s.due)}</Typography>}
      </Box>
      <Stack spacing={1.5} direction={{xs:"column",sm:"row"}}>
        <TextField fullWidth size="small" label="Responsável" disabled={disabled} value={s.owner} onChange={e=>change({owner:e.target.value})}/>
        <TextField fullWidth size="small" select disabled={disabled || cutover} label="Situação" value={s.status}
          onChange={e=>change({status:e.target.value,done:e.target.value==="Concluída"?s.done||today:""})}>
          {["Pendente","Em andamento","Bloqueada","Concluída"].map(v=><MenuItem key={v} value={v}>{v}</MenuItem>)}
        </TextField>
      </Stack>
      <Stack spacing={1.5} direction={{xs:"column",sm:"row"}}>
        <TextField fullWidth type="date" size="small" label="Data prevista" disabled={disabled} slotProps={{inputLabel:{shrink:true}}} value={s.due} onChange={e=>change({due:e.target.value})}/>
        <TextField fullWidth type="date" size="small" label={cutover?"Entrada efetiva":"Conclusão"} disabled={disabled || (cutover && (!admin || fixed))}
          slotProps={{inputLabel:{shrink:true},htmlInput:{max:today}}} value={s.done} onChange={e=>change({done:e.target.value,status:e.target.value?"Concluída":"Pendente"})}/>
      </Stack>
      {cutover && <Typography variant="caption" color="text.secondary">{fixed ? "Data histórica protegida." : "A administração confirma a entrada efetiva. A previsão é a mesma do cadastro."}</Typography>}
      <TextField size="small" disabled={disabled} label="Aceite registrado por" required={required && !!s.done} value={s.acceptance}
        onChange={e=>change({acceptance:e.target.value})} helperText={required?"Identifique quem aprovou a entrega para concluir esta fase.":undefined}/>
      <TextField multiline minRows={3} disabled={disabled} size="small" label="Entregas, decisões e pendências" value={s.notes}
        slotProps={{htmlInput:{maxLength:1000}}} onChange={e=>change({notes:e.target.value})}/>
      {documents && <Button size="small" sx={{alignSelf:"start"}} onClick={documents}>Documentos desta fase</Button>}
    </Stack>
  </Box>;
}

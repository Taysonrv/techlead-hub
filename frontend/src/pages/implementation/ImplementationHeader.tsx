import { MatrixReview } from "./Tracking";
import { Link } from "react-router-dom";
import { useId, useState } from "react";
import { Box, Button, Chip, Collapse, FormControlLabel, Switch, IconButton, MenuItem, Paper, Stack, TextField, Tooltip } from "@mui/material";
import { AddRounded, DownloadOutlined, ExpandLessRounded, ExpandMoreRounded, FilterAltOffOutlined, SettingsOutlined, RefreshOutlined, TuneRounded } from "@mui/icons-material";
import { ClientPeriodFilter } from "../../components/ClientPeriodFilter";
import { PageHeader } from "../../components/PageHeader";
import { SectionInfo } from "../../components/SectionInfo";
import { coordinationPeriodOptions, coordinationPresetRange } from "../../utils/coordinationPeriod";
import { scopes, short, type Data, type Filter, type Member, type Project } from "./portfolio";

type Props = {
  localAuthor:boolean; filters: Filter; options: Project[]; people: Member[]; data: Data;
  canConfigure: boolean; canEdit: boolean; busy: boolean; valid: boolean;
  update: (patch: Partial<Filter>) => void; reset: () => void;
  refresh: () => void; download: () => void;
  edit: (action: "new") => void;
};

const guidance: Record<string, string> = {
  Carteira: "Inclui tickets públicos dos projetos selecionados. Na Coopermutum, o título também identifica chamados abertos pela SIAGRI SISTEMAS.",
  Equipe: "Inclui equipe atual, histórico, abertura ou ação de um integrante vinculado.",
  Compartilhados: "Inclui participação da Implantação em atendimentos com o Suporte ou com tarefa ativa.",
  "Minha operação": "Mostra os atendimentos sob sua responsabilidade atual.",
};

export function ImplementationHeader({ localAuthor, filters, options, people, data, canConfigure, canEdit, busy, valid,
  update, reset, refresh, download, edit }: Props) {
  const [expanded, setExpanded] = useState(false);
  const advancedId = useId();
  const reference = new Date(data.today + "T12:00:00-03:00");
  const preset = coordinationPeriodOptions.find(([key]) => {
    if (key === "custom") return false;
    const range = coordinationPresetRange(key, reference);
    return range.startDate === filters.from && range.endDate === filters.to;
  })?.[0] ?? "custom";
  const period = { startDate: filters.from, endDate: filters.to, preset };
  const person = people.find(m => m.id === filters.person);
  const activeScope = filters.scope !== scopes[0];
  const author = people.find(m => m.id === filters.creator);
  return <>
    <PageHeader eyebrow="Projetos · SIMER" title="Central de Implantação"
      description={canEdit ? "Acompanhamento da carteira SIMER" : "Somente leitura"}
      action={<Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1,
        "&& .MuiButton-root": { width: "auto", flex: { xs: "1 1 auto", sm: "none" } } }}>
        {canEdit && filters.phase==="implementation" && <MatrixReview refresh={refresh}/>}
        {canEdit && <Button variant="contained" startIcon={<AddRounded />} disabled={busy} onClick={()=>edit("new")}>Novo projeto</Button>}
        <Button variant="outlined" startIcon={<DownloadOutlined />} disabled={!valid || busy} onClick={download}>Exportar CSV</Button>
        <Tooltip title="Atualizar dados"><span><IconButton aria-label="Atualizar dados" onClick={refresh} disabled={busy}><RefreshOutlined /></IconButton></span></Tooltip>
        {canConfigure && <Tooltip title="Configurações da Central"><IconButton component={Link} to="/configuracoes#implantacao" aria-label="Configurações da Central"><SettingsOutlined /></IconButton></Tooltip>}
      </Box>} />
    <Paper variant="outlined" component="section" aria-label="Filtros da Central" sx={{ p: 1.75, borderRadius: "var(--hub-radius-lg)", containerType: "inline-size" }}>
      <Box sx={{ display: "grid", alignItems: "center", gap: 1.5, gridTemplateColumns: "minmax(0, 1fr)",
        "@container (min-width: 540px)": { gridTemplateColumns: "repeat(2,minmax(0,1fr))", "& > :last-child": { gridColumn: data.production ? "auto" : "1 / -1" } },
        "@container (min-width: 880px)": { gridTemplateColumns: (data.production ? "minmax(150px,.8fr) " : "") + "minmax(180px,1.4fr) minmax(255px,1fr) auto", "& > :last-child": { gridColumn: "auto" } } }}>
        {data.production && <TextField select label="Carteira" size="small" value={filters.phase} onChange={e => update({ phase: e.target.value, client: "", creator: 0, person: 0 })}>
          <MenuItem value="implementation">Implantação</MenuItem><MenuItem value="production">Produção</MenuItem>
        </TextField>}
        <TextField select label="Projeto" size="small" value={filters.client || "*"} onChange={e => update({ client: e.target.value === "*" ? "" : e.target.value, creator: 0, person: 0 })}>
          <MenuItem value="*">Todos os projetos</MenuItem>{options.map(p => <MenuItem key={p.client} value={p.client}>{short(p.client)}{p.pending && " · A confirmar"}</MenuItem>)}
        </TextField>
        <ClientPeriodFilter title="Implantação" global selected={period} general={period} reference={reference}
          minDate="2026-01-01" hint="A lista usa a abertura. Resolvidos e SLA usam a solução. Tarefas usam a criação ou conclusão."
          onApply={range => { if (range) update({ from: range.startDate, to: range.endDate }); }} />
        <Stack direction="row" sx={{ alignItems: "center", gap: .5, flexWrap: "wrap" }}>
          <Button variant="outlined" startIcon={<TuneRounded />} endIcon={expanded ? <ExpandLessRounded /> : <ExpandMoreRounded />}
            aria-expanded={expanded} aria-controls={advancedId} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Menos filtros" : "Mais filtros"}
          </Button>
          <Tooltip title="Limpar filtros"><IconButton aria-label="Limpar filtros" onClick={() => { reset(); setExpanded(false); }}><FilterAltOffOutlined fontSize="small" /></IconButton></Tooltip>
          <SectionInfo title={guidance[filters.scope] + " O período filtra aberturas e soluções. Em Mais filtros, escolha se deseja incluir pendências anteriores."} />
        </Stack>
      </Box>
      <Collapse in={expanded} id={advancedId}>
        <Box sx={{ display: "grid", gap: 1.5, pt: 2, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))" }}>
          <FormControlLabel sx={{m:0}} label="Incluir chamados anteriores ainda pendentes ou resolvidos no período e tarefas anteriores ativas" control={<Switch checked={!!filters.includePrevious} onChange={e=>update({includePrevious:e.target.checked})}/>}/>
          <TextField select label="Visão" size="small" value={filters.scope} onChange={e => update({ scope: e.target.value, creator: 0, person: 0 })}>
            {scopes.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
          {!localAuthor && <TextField select label="Aberto por (Opened By)" size="small" value={filters.creator || 0} onChange={e=>update({creator:Number(e.target.value),person:0})}>
            <MenuItem value={0}>Todos os autores</MenuItem>
            {people.map(m=><MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}
          </TextField>}
          <TextField select label="Participante" size="small" value={filters.person} onChange={e => update({ creator: 0, person: Number(e.target.value) })}>
            <MenuItem value={0}>Todos</MenuItem>{people.map(m => <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}
          </TextField>
        </Box>
      </Collapse>
      {!expanded && (filters.includePrevious || activeScope || !!filters.person || (!localAuthor && !!filters.creator)) && <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", mt: 1.5 }}>
        {filters.includePrevious && <Chip label="Inclui anteriores" size="small" onDelete={()=>update({includePrevious:false})}/>}
        {activeScope && <Chip size="small" label={filters.scope} onDelete={() => update({ scope: scopes[0] })} />}
        {!localAuthor && !!filters.creator && <Chip size="small" label={"Aberto por · "+(author?.name||"Consultor")} onDelete={()=>update({creator:0})} />}
        {!!filters.person && <Chip size="small" label={person?.name || "Participante indisponível"} onDelete={() => update({ creator: 0, person: 0 })} />}
      </Stack>}
    </Paper>
  </>;
}

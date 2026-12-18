import { useId, useState } from "react";
import { Box, Button, Chip, Collapse, IconButton, ListItemIcon, Menu, MenuItem, Paper, Stack, TextField, Tooltip } from "@mui/material";
import { AddRounded, CalendarMonthOutlined, DownloadOutlined, ExpandLessRounded, ExpandMoreRounded, FilterAltOffOutlined, GroupsOutlined, MoreHorizRounded, RefreshOutlined, TuneRounded } from "@mui/icons-material";
import { ClientPeriodFilter } from "../../components/ClientPeriodFilter";
import { PageHeader } from "../../components/PageHeader";
import { SectionInfo } from "../../components/SectionInfo";
import { coordinationPeriodOptions, coordinationPresetRange } from "../../utils/coordinationPeriod";
import { scopes, short, type Data, type Filter, type Member, type Project } from "./portfolio";

type Props = {
  filters: Filter; options: Project[]; people: Member[]; data: Data;
  admin: boolean; canEdit: boolean; busy: boolean; valid: boolean;
  update: (patch: Partial<Filter>) => void; reset: () => void;
  refresh: () => void; download: () => void; schedule: () => void;
  edit: (action: "teams" | "new") => void;
};

const guidance: Record<string, string> = {
  Carteira: "Inclui tickets públicos dos projetos selecionados. Na Coopermutum, o título também identifica chamados abertos pela SIAGRI SISTEMAS.",
  Equipe: "Inclui equipe atual, histórico, abertura ou ação de um integrante vinculado.",
  Compartilhados: "Inclui participação da Implantação em atendimentos com o Suporte ou com tarefa ativa.",
  "Minha operação": "Mostra os atendimentos sob sua responsabilidade atual.",
};

export function ImplementationHeader({ filters, options, people, data, admin, canEdit, busy, valid,
  update, reset, refresh, download, schedule, edit }: Props) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const advancedId = useId();
  const menuId = useId();
  const reference = new Date(data.today + "T12:00:00-03:00");
  const preset = coordinationPeriodOptions.find(([key]) => {
    if (key === "custom") return false;
    const range = coordinationPresetRange(key, reference);
    return range.startDate === filters.from && range.endDate === filters.to;
  })?.[0] ?? "custom";
  const period = { startDate: filters.from, endDate: filters.to, preset };
  const person = people.find(m => m.id === filters.person);
  const activeScope = filters.scope !== scopes[0];
  const consulted = new Date(data.asOf).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  function choose(action: "teams" | "new") {
    setAnchor(null);
    edit(action);
  }

  return <>
    <PageHeader eyebrow="Projetos · SIMER" title="Central de Implantação"
      description={`Consulta em ${consulted} · Brasília${canEdit ? "" : " · Somente leitura"}`}
      action={<Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1,
        "&& .MuiButton-root": { width: "auto", flex: { xs: "1 1 auto", sm: "none" } } }}>
        <Button variant="outlined" startIcon={<CalendarMonthOutlined />} disabled={busy} onClick={schedule}>Escala de go-live</Button>
        <Button variant="contained" startIcon={<DownloadOutlined />} disabled={!valid || busy} onClick={download}>Exportar CSV</Button>
        <Tooltip title="Atualizar dados"><span><IconButton aria-label="Atualizar dados" onClick={refresh} disabled={busy}><RefreshOutlined /></IconButton></span></Tooltip>
        {admin && <>
          <Tooltip title="Mais ações"><IconButton aria-label="Mais ações" aria-haspopup="menu" aria-expanded={!!anchor}
            aria-controls={anchor ? menuId : undefined} onClick={event => setAnchor(event.currentTarget)}><MoreHorizRounded /></IconButton></Tooltip>
          <Menu id={menuId} anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
            <MenuItem disabled={busy} onClick={() => choose("new")}><ListItemIcon><AddRounded /></ListItemIcon>Novo projeto</MenuItem>
            <MenuItem disabled={busy} onClick={() => choose("teams")}><ListItemIcon><GroupsOutlined /></ListItemIcon>Equipes</MenuItem>
          </Menu>
        </>}
      </Box>} />
    <Paper variant="outlined" component="section" aria-label="Filtros da Central" sx={{ p: 1.75, borderRadius: "var(--hub-radius-lg)", containerType: "inline-size" }}>
      <Box sx={{ display: "grid", alignItems: "center", gap: 1.5, gridTemplateColumns: "minmax(0, 1fr)",
        "@container (min-width: 540px)": { gridTemplateColumns: "repeat(2,minmax(0,1fr))", "& > :last-child": { gridColumn: data.production ? "auto" : "1 / -1" } },
        "@container (min-width: 880px)": { gridTemplateColumns: (data.production ? "minmax(150px,.8fr) " : "") + "minmax(180px,1.4fr) minmax(255px,1fr) auto", "& > :last-child": { gridColumn: "auto" } } }}>
        {data.production && <TextField select label="Carteira" size="small" value={filters.phase} onChange={e => update({ phase: e.target.value, client: "", person: 0 })}>
          <MenuItem value="implementation">Implantação</MenuItem><MenuItem value="production">Produção</MenuItem>
        </TextField>}
        <TextField select label="Projeto" size="small" value={filters.client || "*"} onChange={e => update({ client: e.target.value === "*" ? "" : e.target.value, person: 0 })}>
          <MenuItem value="*">Todos os projetos</MenuItem>{options.map(p => <MenuItem key={p.client} value={p.client}>{short(p.client)}{p.pending && " · A confirmar"}</MenuItem>)}
        </TextField>
        <ClientPeriodFilter title="Implantação" global selected={period} general={period} reference={reference}
          minDate="2026-01-01" hint="Filtra aberturas e soluções. As pendências atuais incluem meses anteriores."
          onApply={range => { if (range) update({ from: range.startDate, to: range.endDate }); }} />
        <Stack direction="row" sx={{ alignItems: "center", gap: .5, flexWrap: "wrap" }}>
          <Button variant="outlined" startIcon={<TuneRounded />} endIcon={expanded ? <ExpandLessRounded /> : <ExpandMoreRounded />}
            aria-expanded={expanded} aria-controls={advancedId} onClick={() => setExpanded(!expanded)}>
            {expanded ? "Menos filtros" : "Mais filtros"}
          </Button>
          <Tooltip title="Limpar filtros"><IconButton aria-label="Limpar filtros" onClick={() => { reset(); setExpanded(false); }}><FilterAltOffOutlined fontSize="small" /></IconButton></Tooltip>
          <SectionInfo title={guidance[filters.scope] + " O período filtra aberturas e soluções. As pendências incluem meses anteriores."} />
        </Stack>
      </Box>
      <Collapse in={expanded} id={advancedId}>
        <Box sx={{ display: "grid", gap: 1.5, pt: 2, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))" }}>
          <TextField select label="Visão" size="small" value={filters.scope} onChange={e => update({ scope: e.target.value, person: 0 })}>
            {scopes.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
          <TextField select label="Participante" size="small" value={filters.person} onChange={e => update({ person: Number(e.target.value) })}>
            <MenuItem value={0}>Todos</MenuItem>{people.map(m => <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}
          </TextField>
        </Box>
      </Collapse>
      {!expanded && (activeScope || !!filters.person) && <Stack direction="row" sx={{ gap: 1, flexWrap: "wrap", mt: 1.5 }}>
        {activeScope && <Chip size="small" label={filters.scope} onDelete={() => update({ scope: scopes[0] })} />}
        {!!filters.person && <Chip size="small" label={person?.name || "Participante indisponível"} onDelete={() => update({ person: 0 })} />}
      </Stack>}
    </Paper>
  </>;
}

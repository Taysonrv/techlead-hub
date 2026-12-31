import { selectableOwner } from "../indicators/filterOptions";
import { useState } from "react";
import { Autocomplete, Box, Button, ButtonBase, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { ownerBreakdown, ownerName } from "../../utils/teamResultsAnalytics";
import type { OperationalPeriod } from "../../utils/operationalMetrics";
import { Panel } from "./Panel";
import { date, interval, number, palette, type Props, type Ticket } from "./shared";

type Group = {
  title: string;
  subtitle: string;
  orderBy: string;
  metrics: { name: string; color: string; tickets: Ticket[] }[];
};

function OwnerBars({ group, active, selected, inspect }: {
  group: Group; active: boolean; selected: string[]; inspect: Props["inspect"];
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const { columns, visible, owners, peak, sortedBy } = ownerBreakdown(group.metrics, selected, hidden, group.orderBy);
  return <Box component="section" aria-label={group.title} sx={{ display: active ? "block" : "none", displayPrint: "block" }}>
    <Typography variant="subtitle2" sx={{ display: "none", displayPrint: "block", mt: 2 }}>
      {group.title} · {group.subtitle}
    </Typography>
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 175px), 1fr))", gap: 1, my: 1.5 }}>
      {columns.map(({ name, total, color }) => {
        const enabled = !hidden.includes(name);
        return <ButtonBase key={name} aria-pressed={enabled} title={(enabled ? "Ocultar " : "Exibir ") + name}
          onClick={() => setHidden(items => enabled ? [...items, name] : items.filter(item => item !== name))}
          sx={{ gap: 1, px: 1.5, py: 1, borderRadius: 1.5, border: 1, textAlign: "left",
            bgcolor: enabled ? "color-mix(in srgb, " + color + " 7%, transparent)" : "transparent",
            borderColor: enabled ? "color-mix(in srgb, " + color + " 26%, transparent)" : "divider",
            "&:hover, &:focus-visible": { borderColor: color } }}>
          <Box component="span" sx={{ width: 10, height: 10, flexShrink: 0, bgcolor: enabled ? color : "action.disabled", borderRadius: "50%" }} />
          <Typography component="span" variant="body2" sx={{ fontWeight: 700, textDecoration: enabled ? "none" : "line-through" }}>{name}</Typography>
          <Box component="strong" sx={{ ml: "auto", fontSize: "1.3rem", color: enabled ? color : "text.secondary" }}>{number(total)}</Box>
        </ButtonBase>;
      })}
    </Box>
    {!visible.length ? <Button onClick={() => setHidden([])}>Mostrar todos os indicadores</Button> :
      !owners.length ? <Typography color="text.secondary">Sem registros neste recorte.</Typography> :
      <Box className="owner-chart" style={{ gridTemplateColumns: "minmax(0, 28%) repeat(" + visible.length + ", minmax(0, 1fr))" }}>
        <Box className="owner-row owner-heading">
          <span>Responsável</span>
          {visible.map(c => <span key={c.name}>{c.name}{c.name === sortedBy &&
            <span aria-label="Ordem decrescente" title="Ordem decrescente"> ↓</span>}</span>)}
        </Box>
        {owners.map(owner => <Box key={owner} className="owner-row">
          <Box className="owner-name">
            <span aria-hidden="true">{owner === "Sem responsável" ? "—" : owner.split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase()}</span>
            {owner}
          </Box>
          {visible.map(c => {
            const tickets = c.byOwner.get(owner) ?? [];
            const title = owner + " · " + c.name;
            return <ButtonBase key={c.name} className="owner-measure" disabled={!tickets.length}
              aria-label={title + " · " + number(tickets.length)} onClick={() => inspect(title, tickets)}>
              <span className="owner-label">{c.name}</span>
              <span className="hub-card-track" aria-hidden="true">
                {!!tickets.length && <span style={{ width: tickets.length / peak * 100 + "%", minWidth: 3, backgroundColor: c.color }} />}
              </span>
              <strong>{number(tickets.length)}</strong>
            </ButtonBase>;
          })}
        </Box>)}
      </Box>}
  </Box>;
}

export function OwnerComparison({ results, inspect, selected, onSelect, week, month, range }: Props & {
  selected: string[]; onSelect: (names: string[]) => void; week: Ticket[]; month: Ticket[]; range: OperationalPeriod;
}) {
  const [view, setView] = useState(0);
  const names = [...new Set([...results.team.map(t => t.name), ...week.map(ownerName), ...month.map(ownerName)])]
    .filter(selectableOwner)
    .sort((a,b) => a.localeCompare(b, "pt-BR"));
  const pair = selected.filter(name => names.includes(name));
  const groups: Group[] = [
    { title: "Período", subtitle: interval(range.start, range.end) + " · responsável atual", orderBy: "Resolvidos", metrics: [
      { name: "Abertos", color: palette[1], tickets: results.opened },
      { name: "Resolvidos", color: palette[0], tickets: results.resolved },
      { name: "Já fechados", color: palette[3], tickets: results.closed },
    ] },
    { title: "Backlog", subtitle: "Posição atual · inclui chamados anteriores ao período", orderBy: "Backlog", metrics: [
      { name: "Backlog", color: palette[1], tickets: results.backlog },
      { name: "Parados", color: palette[2], tickets: results.stopped },
    ] },
    { title: "Acumulados", subtitle: "Resoluções até " + date(range.end), orderBy: "Resolvidos no mês", metrics: [
      { name: "Resolvidos na semana", color: palette[1], tickets: week },
      { name: "Resolvidos no mês", color: palette[0], tickets: month },
    ] },
  ];
  return <Panel id="team-results-owners" title="Resultados por responsável" subtitle={groups[view].subtitle}
    info="A atribuição é do responsável atual. Já fechados fazem parte dos resolvidos e parados fazem parte do backlog. As barras usam uma escala comum entre os indicadores visíveis.">
    <Box id="team-results-backlog" sx={{ fontVariantNumeric: "tabular-nums", pt: .75 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, justifyContent: "space-between", displayPrint: "none" }}>
        <ToggleButtonGroup size="small" exclusive value={view} aria-label="Visão dos responsáveis"
          onChange={(_, next) => { if (next !== null) setView(next); }}
          sx={{ maxWidth: "100%", "& button": { textTransform: "none", px: 1.5, fontWeight: 700 },
            "& .Mui-selected": { color: "var(--hub-action-text)", bgcolor: "action.selected" },
            "@container (max-width: 380px)": { "& button": { px: .75, fontSize: ".75rem" } } }}>
          {groups.map((g, i) => <ToggleButton key={g.title} value={i}>{g.title}</ToggleButton>)}
        </ToggleButtonGroup>
        <Autocomplete id="team-pair" multiple size="small" options={names} value={pair} filterSelectedOptions
          getOptionDisabled={() => pair.length >= 2} onChange={(_, v) => onSelect(v)}
          sx={{ flex: "1 1 320px", maxWidth: 560, minWidth: 0 }}
          renderInput={params => <TextField {...params} label="Comparar até dois responsáveis" />} />
      </Box>
      {groups.map((group, i) => <OwnerBars key={group.title} group={group} active={i === view} selected={pair} inspect={inspect} />)}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5, displayPrint: "none" }}>
        Filtre pelos indicadores acima. Selecione uma barra para ver os atendimentos.
      </Typography>
    </Box>
  </Panel>;
}

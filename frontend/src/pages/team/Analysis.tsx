import { Autocomplete, Box, Button, LinearProgress, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { DonutAnalysisCard } from "../../components/DashboardCards";
import { SelectableHorizontalBars } from "../../components/ExecutiveChartControls";
import { buildOperationalCohorts, type OperationalPeriod } from "../../utils/operationalMetrics";
import { ownerName, teamPeriodRange } from "../../utils/teamResultsAnalytics";
import { Panel } from "./Panel";
import { columns, interval, number, palette, pct, type Props, type Ticket } from "./shared";

function distribution(rows: Ticket[], nameFor: (t: Ticket) => string | null | undefined) {
  const groups = new Map<string, Ticket[]>();
  for (const ticket of rows) {
    const label = nameFor(ticket)?.trim() || "Não informado";
    const items = groups.get(label) ?? [];
    items.push(ticket);
    groups.set(label, items);
  }
  const ordered = [...groups].sort((a,b) => b[1].length - a[1].length || a[0].localeCompare(b[0],"pt-BR"));
  if (ordered.length > 7) {
    const tail = ordered.splice(6);
    ordered.push(["Demais (" + tail.length + " grupos)", tail.flatMap(([,items]) => items)]);
  }
  return ordered.map(([label, tickets], i) => ({ label, tickets, total: tickets.length, color: palette[i] }));
}

export function PortfolioAnalysis({ results, inspect }: Props) {
  const groups = [
    { id: "status", title: "Status do backlog", subtitle: "Todos os ativos na última consulta", data: distribution(results.backlog, t => t.status || t.baseStatus) },
    { id: "by-type", title: "Entradas por categoria", subtitle: "Abertos no período", data: distribution(results.opened, t => t.category) },
    { id: "by-client", title: "Clientes com mais entradas", subtitle: "Abertos no período", data: distribution(results.opened, t => t.client) },
    { id: "by-service", title: "Serviços mais demandados", subtitle: "Abertos no período", data: distribution(results.opened, t => t.serviceSecondLevel || t.serviceFirstLevel || t.service) },
  ];
  return <Box sx={columns}>
    {groups.map(({ id, title, subtitle, data }, i) => {
      const open = (label: string) => inspect(title + " · " + label, data.find(d => d.label === label)?.tickets ?? []);
      if (i < 2 && data.length) return <Box key={id} id={"team-results-" + id} sx={{ minWidth: 0 }}>
        <DonutAnalysisCard title={title} subtitle={subtitle} data={data} colors={palette} inspectLegend onItemClick={open} />
      </Box>;
      return <Panel key={id} id={"team-results-" + id} title={title} subtitle={subtitle}
        info="Selecione uma categoria para conferir os chamados. O grupo Demais reúne as categorias de menor volume.">
        {data.length ? <SelectableHorizontalBars embedded title="" description="" onInspect={open}
          parts={data.map(d => ({ name: d.label, value: d.total, color: d.color }))} /> :
          <Typography color="text.secondary">{i ? "Sem aberturas neste período." : "Nenhum chamado ativo."}</Typography>}
      </Panel>;
    })}
  </Box>;
}

export function Quality({ results, inspect }: Props) {
  const { responseSla, solutionSla, csat, opened, resolved } = results;
  const metrics = [
    { id: "response-sla", title: "SLA de primeira resposta", sla: responseSla, base: opened,
      subtitle: "Abertos no período, exceto cancelados", info: "Compara o primeiro retorno com o prazo de resposta." },
    { id: "solution-sla", title: "SLA de solução", sla: solutionSla, base: resolved,
      subtitle: "Resolvidos no período", info: "Compara a resolução com o vencimento. Exclui adequações e solicitações conforme a regra do Dashboard." },
  ];
  return <Box sx={{ ...columns, gridTemplateColumns: { xs: "minmax(0,1fr)", lg: "repeat(3, minmax(0,1fr))" } }}>
    {metrics.map(({ id, title, subtitle, sla, base, info }) => {
      const eligible = new Set([...sla.measuredTickets, ...sla.unmeasuredTickets]);
      const groups = [
        { label: "No prazo", rows: sla.withinTickets, color: palette[0] },
        { label: "Fora do prazo", rows: sla.outsideTickets, color: palette[5] },
        { label: "Sem medição", rows: sla.unmeasuredTickets, color: palette[2] },
        { label: "Fora da regra", rows: base.filter(t => !eligible.has(t)), color: palette[6] },
      ];
      return <Panel key={id} id={"team-results-" + id} title={title} subtitle={subtitle}
        info={info + " Apenas chamados com as duas datas válidas entram no percentual."} accent={palette[1]}>
        <Button disabled={!sla.measured} onClick={() => inspect(title, sla.measuredTickets)} sx={{ fontSize: "2rem", fontWeight: 900, px: 0, color: "text.primary" }}>{pct(sla.percentage)}</Button>
        <Typography variant="body2" color="text.secondary">{sla.measured ? sla.within + " no prazo de " + sla.measured + " medidos" : "Sem medições válidas"}</Typography>
        <LinearProgress aria-label={title} variant="determinate" value={sla.percentage ?? 0} sx={{ my: 2, height: 7, borderRadius: 4, bgcolor: "action.hover" }} />
        {groups.map(({ label, rows, color }) => <Button key={label} fullWidth disabled={!rows.length}
          onClick={() => inspect(title + " · " + label, rows)} sx={{ justifyContent: "space-between", color: "text.primary", px: .5 }}>
          {label}<Box sx={{ color: rows.length ? color : "inherit" }}>{number(rows.length)}</Box>
        </Button>)}
      </Panel>;
    })}
    <Panel id="team-results-csat-detail" title="Satisfação · CSAT" subtitle="Respostas recebidas no período"
      info="Percentual de notas 4 e 5 sobre as respostas válidas de 1 a 5. Um atendimento pode ter mais de uma avaliação.">
      <Button disabled={!csat.measured} onClick={() => inspect("Avaliações de satisfação", csat.tickets)}
        sx={{ fontSize: "2rem", fontWeight: 900, px: 0, color: "text.primary" }}>{pct(csat.percentage)}</Button>
      <Typography variant="body2" color="text.secondary">{csat.measured ? csat.positive + " positivas de " + csat.measured + " respostas" : "Sem avaliações válidas"}</Typography>
      <LinearProgress aria-label="CSAT" variant="determinate" value={csat.percentage ?? 0} sx={{ my: 2, height: 7, borderRadius: 4, bgcolor: "action.hover" }} />
      <Typography variant="body2">Notas 4 e 5 · {csat.positive}</Typography>
      <Typography variant="body2" sx={{ mt: 1.5 }}>Notas de 1 a 3 · {csat.measured - csat.positive}</Typography>
      <Button sx={{ mt: 2 }} disabled={!csat.measured} onClick={() => inspect("Avaliações de satisfação", csat.tickets)}>
        Ver atendimentos ({csat.tickets.length})
      </Button>
    </Panel>
  </Box>;
}

export function TeamAnalysis({ results, inspect, scope, range, selected, onSelect }: Props & {
  scope: Ticket[]; range: OperationalPeriod; selected: string[]; onSelect: (names: string[]) => void;
}) {
  const { comparison, previous, team, opened, resolved, closed, backlog, stopped } = results;
  const windows = (["week","month","semester"] as const).map((period, i) => {
    const bounds = teamPeriodRange(period, "", "", range.end)!;
    return { name: ["Semana", "Mês", "Semestre"][i], bounds, ...buildOperationalCohorts(scope, bounds, "allImported") };
  });
  const rows = [
    { name: "Seleção", bounds: range, entries: opened, resolved, closed },
    { name: "Comparação", bounds: { start: comparison.previousStart, end: comparison.previousEnd }, ...previous },
    ...windows.filter((w, index) => +w.bounds.start !== +range.start && windows.findIndex(entry => +entry.bounds.start === +w.bounds.start) === index),
  ];
  const metrics = [
    { name: "Abertos", items: opened }, { name: "Resolvidos", items: resolved }, { name: "Já fechados", items: closed },
    { name: "Backlog", items: backlog }, { name: "Parados", items: stopped },
    { name: "Resolvidos na semana", items: windows[0].resolved }, { name: "Resolvidos no mês", items: windows[1].resolved },
  ].map(({ name, items }) => {
    const byOwner = new Map<string, Ticket[]>();
    for (const t of items) {
      const key = ownerName(t);
      const list = byOwner.get(key) ?? [];
      list.push(t);
      byOwner.set(key, list);
    }
    return { name, byOwner };
  });
  const names = [...new Set([...team.map(t => t.name), ...metrics.flatMap(m => [...m.byOwner.keys()])])];
  const pair = selected.filter(name => names.includes(name));
  const cell = (label: string, items: Ticket[]) => <TableCell key={label} align="right" sx={{ whiteSpace: "nowrap" }}>
    <Button size="small" disabled={!items.length} aria-label={label + " · " + items.length} onClick={() => inspect(label, items)}
      sx={{ minWidth: 34, fontVariantNumeric: "tabular-nums" }}>{number(items.length)}</Button>
  </TableCell>;
  return <Stack spacing={2} sx={{ "& th": { lineHeight: 1.35, wordBreak: "normal", overflowWrap: "normal" }, "& td, & th": { px: 1.25 } }}>
    <Panel id="team-results-owners" title="Resultados por responsável" subtitle="Atribuição atual · semana e mês até a data final selecionada"
      info="O responsável atual pode ser diferente de quem resolveu o chamado. Os parados fazem parte do backlog e os já fechados fazem parte das resoluções.">
      <Autocomplete id="team-pair" multiple size="small" options={names} value={pair} filterSelectedOptions
        getOptionDisabled={() => pair.length >= 2} onChange={(_, v) => onSelect(v)}
        sx={{ maxWidth: 650, my: 1.5 }} renderInput={params => <TextField {...params} label="Comparar até dois responsáveis" />} />
      <TableContainer id="team-results-backlog"><Table size="small" aria-label="Resultados por responsável" sx={{ minWidth: 875 }}>
        <TableHead><TableRow><TableCell sx={{ minWidth: 205 }}>Responsável</TableCell>
          {metrics.map(m => <TableCell key={m.name} align="right">{m.name}</TableCell>)}
        </TableRow></TableHead>
        <TableBody>{(pair.length ? pair : names).map(name => <TableRow hover key={name}>
          <TableCell sx={{ fontWeight: 750 }}>{name}</TableCell>
          {metrics.map(m => cell(name + " · " + m.name, m.byOwner.get(name) ?? []))}
        </TableRow>)}</TableBody>
      </Table></TableContainer>
      {!names.length && <Typography color="text.secondary">Sem movimentação ou pendências para exibir.</Typography>}
    </Panel>
    <Panel id="team-results-comparison" title="Comparativo de volume" subtitle="Já fechados são parte dos resolvidos. Os acumulados terminam no último dia da seleção."
      info="As aberturas seguem a criação e as resoluções seguem a data de solução. Já fechados considera o status atual de fechamento e exclui cancelados.">
      <TableContainer><Table size="small" aria-label="Comparativo de volume" sx={{ minWidth: 565 }}>
        <TableHead><TableRow><TableCell>Período</TableCell>{["Abertos","Resolvidos","Já fechados"].map(v => <TableCell align="right" key={v}>{v}</TableCell>)}</TableRow></TableHead>
        <TableBody>{rows.map(row => <TableRow hover key={row.name}>
          <TableCell><strong>{row.name}</strong> · {interval(row.bounds.start, row.bounds.end)}</TableCell>
          {cell(row.name + " · Abertos", row.entries)}{cell(row.name + " · Resolvidos", row.resolved)}{cell(row.name + " · Já fechados", row.closed)}
        </TableRow>)}</TableBody>
      </Table></TableContainer>
    </Panel>
  </Stack>;
}

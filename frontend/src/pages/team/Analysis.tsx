import { Autocomplete, Box, Button, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { ResultDistribution } from "../../components/ResultCharts";
import { buildOperationalCohorts, type OperationalPeriod } from "../../utils/operationalMetrics";
import { ownerName, teamPeriodRange } from "../../utils/teamResultsAnalytics";
import { Panel } from "./Panel";
import { columns, interval, number, palette, type Props, type Ticket } from "./shared";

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
      return <Panel key={id} id={"team-results-" + id} title={title} subtitle={subtitle} accent={palette[i]}
        info="A legenda recalcula as participações entre os grupos visíveis. Após os seis primeiros, os demais são agrupados quando há mais de sete grupos.">
        {data.length ? <ResultDistribution mode={i < 2 ? "donut" : "bars"}
          parts={data.map(d => ({ key: d.label, name: d.label, value: d.total, color: d.color }))}
          onInspect={keys => inspect(title + " · " + (keys.length === 1 ? keys[0] : "Grupos visíveis"),
            data.filter(d => keys.includes(d.label)).flatMap(d => d.tickets))} /> :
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
      subtitle: "Resolvidos no período", info: "Compara a resolução com o vencimento. Exclui adequações, evoluções e solicitações conforme a regra do Dashboard." },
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
        <ResultDistribution mode="ratio" unit="no prazo"
          parts={groups.slice(0, 2).map(g => ({ key: g.label, name: g.label, value: g.rows.length, color: g.color }))}
          onInspect={keys => inspect(title + " · " + (keys.length === 1 ? keys[0] : "Medições"),
            groups.filter(g => keys.includes(g.label)).flatMap(g => g.rows))} />
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>Fora do cálculo</Typography>
        {groups.slice(2).map(({ label, rows }) => <Button key={label} fullWidth disabled={!rows.length}
          onClick={() => inspect(title + " · " + label, rows)} sx={{ justifyContent: "space-between", color: "text.secondary", px: .75 }}>
          {label}<strong>{number(rows.length)}</strong>
        </Button>)}
      </Panel>;
    })}
    <Panel id="team-results-csat-detail" title="Satisfação · CSAT" subtitle="Respostas recebidas no período"
      info="Percentual de notas 4 e 5 sobre as respostas válidas de 1 a 5. O detalhe reúne os atendimentos sem duplicá-los.">
      <ResultDistribution mode="ratio" unit="positivas" parts={[
        { key: "positive", name: "Notas 4 e 5", value: csat.positive, color: palette[0] },
        { key: "other", name: "Notas de 1 a 3", value: csat.measured - csat.positive, color: palette[5] },
      ]} onInspect={keys => {
        if (keys.length === 2) inspect("Avaliações de satisfação", csat.tickets);
        else if (keys[0] === "positive") inspect("Notas 4 e 5", csat.positiveTickets);
        else inspect("Notas de 1 a 3", csat.otherTickets);
      }} />
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
        Um atendimento pode receber várias avaliações.
      </Typography>
      <Button disabled={!csat.measured} onClick={() => inspect("Avaliações de satisfação", csat.tickets)}>
        Ver todos os atendimentos ({csat.tickets.length})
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
      sx={{ minWidth: 34, color: "var(--hub-action-text)", fontVariantNumeric: "tabular-nums" }}>{number(items.length)}</Button>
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

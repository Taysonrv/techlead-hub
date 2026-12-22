import { Box, Button, Card, CardContent, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { KpiCard } from "./KpiCard";
import { KpiGrid } from "./KpiGrid";
import { SelectableLines, SelectableHorizontalBars } from "./ExecutiveChartControls";
import { buildClientDeliveries, isCorrectionDelivery, isEvolutionDelivery, type DeliveryTicket, type DeliveryItem } from "../utils/clientDeliveries";
import { clientDateBounds, previousClientRange } from "../utils/clientPeriods";
import { formatCoordinationRange, groupCoordinationTimeline } from "../utils/coordinationPeriod";
import type { ClientPeriods } from "./ClientPeriodFilter";

export function ClientDeliveryInsights({ tickets, start, end, periods, teamRange, compareWith, onShowTickets }: {
  tickets: DeliveryTicket[]; start: Date; end: Date; periods?: ClientPeriods; teamRange?: { startDate: string; endDate: string }; compareWith?: { start: Date; end: Date };
  onShowTickets: (title: string, ids: number[], key: string) => void;
}) {
  const cache = new Map<string, ReturnType<typeof buildClientDeliveries>>();
  function analysisFor(key: string) {
    const range = periods?.rangeFor(key);
    const cacheKey = range ? range.startDate + "/" + range.endDate : "team";
    const cached = cache.get(cacheKey);
    if (cached) return cached;
    const bounds = range ? clientDateBounds(range) : { start, end };
    const previous = range ? clientDateBounds(previousClientRange(range)) : compareWith;
    const analysis = buildClientDeliveries(tickets, bounds.start, bounds.end, previous);
    cache.set(cacheKey, analysis);
    return analysis;
  }
  const inspect = (key: string, title: string, items: DeliveryItem[]) =>
    onShowTickets(title, [...new Set(items.flatMap(item => item.ticketIds))], key);
  const comparison = analysisFor("delivery-comparison");
  const comparisonRange = periods?.rangeFor("delivery-comparison");
  const corrections = analysisFor("corrections-delivered").corrections;
  const evolutions = analysisFor("evolutions-delivered").evolutions;
  const versions = analysisFor("delivered-versions");
  const change = analysisFor("delivery-change");
  const chart = analysisFor("delivery-trend");
  const chartRange = periods?.rangeFor("delivery-trend") ?? teamRange;
  const byVersion = analysisFor("delivery-by-version");
  const trace = analysisFor("delivery-trace");
  const traceRange = periods?.rangeFor("delivery-trace");
  const traceBounds = traceRange ? clientDateBounds(traceRange) : null;
  const linkedInRange = traceBounds ? new Set(tickets.flatMap(ticket => {
    const opening = Date.parse(ticket.createdDate ?? "");
    return opening >= traceBounds.start.getTime() && opening <= traceBounds.end.getTime() ? [ticket.id] : [];
  })) : null;
  const inTraceRange = (items: DeliveryItem[]) => !linkedInRange ? items : items.filter(item => item.ticketIds.some(id => linkedInRange.has(id)));
  const delta = change.delivered.length - change.previous.filter(item => item.version).length;
  const date = (value: Date) => value.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const data = chartRange ? groupCoordinationTimeline(chart.delivered, chartRange, item => item.closedAt ?? undefined).buckets.map(bucket => ({
    month: bucket.startDate, label: bucket.label, rows: bucket.items,
    corrections: bucket.items.filter(isCorrectionDelivery).length,
    evolutions: bucket.items.filter(isEvolutionDelivery).length,
  })) : chart.months;
  const metrics = [
    { key: "corrections-delivered", title: "Correções entregues", value: corrections.length, items: corrections,
      detail: "Tasks únicas concluídas com versão", info: "Correções Clientes pela data oficial de conclusão no Azure." },
    { key: "evolutions-delivered", title: "Evoluções entregues", value: evolutions.length, items: evolutions,
      detail: "Tasks únicas concluídas com versão", info: "Evoluções pela data oficial de conclusão no Azure." },
    { key: "delivered-versions", title: "Versões com entregas", value: versions.versions.length, items: versions.delivered,
      detail: "Versões vinculadas às conclusões", info: "Versões registradas nas Tasks concluídas no intervalo." },
    { key: "delivery-change", title: "Entregas versus período anterior", value: (delta > 0 ? "+" : "") + delta, items: change.delivered,
      detail: change.delivered.length + " atuais · " + change.previous.filter(item => item.version).length + " anteriores",
      info: "Diferença no volume de correções e evoluções concluídas com versão." },
  ];

  return <Card component="section" variant="outlined" sx={{ mb: 2, borderRadius: 3 }}>
    <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <Typography variant="h6" sx={{ fontWeight: 850 }}>Correções e versões no período</Typography>
        {periods?.control("delivery-comparison", "Comparação de atendimentos")}
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {comparisonRange ? "Período " + formatCoordinationRange(comparisonRange) + " · anterior " + formatCoordinationRange(previousClientRange(comparisonRange))
          : "Conclusões de " + date(start) + " a " + date(comparison.cutoff) + " · comparação com " + date(comparison.previousStart) + " a " + date(comparison.previousEnd) + "."}
      </Typography>
      <TableContainer sx={{ mb: 2 }}>
        <Table size="small" aria-label="Comparação entre períodos">
          <TableHead><TableRow>
            <TableCell>Indicador</TableCell><TableCell align="right">Anterior</TableCell><TableCell align="right">Atual</TableCell>
            <TableCell align="right">Diferença</TableCell><TableCell align="right">Variação</TableCell>
          </TableRow></TableHead>
          <TableBody>{comparison.movements.map(row => <TableRow key={row.label}>
            <TableCell>{row.label}</TableCell><TableCell align="right">{row.previous}</TableCell><TableCell align="right">{row.current}</TableCell>
            <TableCell align="right">{row.difference > 0 ? "+" : ""}{row.difference}</TableCell>
            <TableCell align="right">{row.rate === null ? "Sem base anterior" : row.rate.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%"}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </TableContainer>
      <KpiGrid sx={{ gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(4,minmax(0,1fr))" }, mb: 2 }}>
        {metrics.map(metric => <KpiCard key={metric.key} title={metric.title} value={metric.value} subtitle={metric.detail}
          info={metric.info} appearance={teamRange ? "neutral" : undefined} footer={periods?.control(metric.key, metric.title)}
          onClick={() => inspect(metric.key, metric.title, metric.items)} />)}
      </KpiGrid>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0,1fr)", [teamRange ? "lg" : "xl"]: "repeat(2, minmax(0,1fr))" }, gap: 2, mb: 2 }}>
        <SelectableLines title={chartRange ? "Evolução das entregas" : "Evolução das entregas — seis meses"}
          description={chartRange ? "Conclusões oficiais no Azure com versão registrada no intervalo." : "Conclusão oficial no Azure, com versão; último mês até o corte. Meses anteriores completos."}
          action={periods?.control("delivery-trend", "Evolução das entregas")}
          data={data.map(({ rows: _rows, ...row }) => row)}
          series={[{ key: "corrections", name: "Correções", color: "#197350" }, { key: "evolutions", name: "Evoluções", color: "#316885" }]}
          onInspect={(period, key) => {
            const row = data.find(item => item.month === period);
            const matches = key === "corrections" ? isCorrectionDelivery : isEvolutionDelivery;
            inspect("delivery-trend", "Entregas em " + (row && "label" in row ? row.label : period),
              row?.rows.filter(matches) ?? []);
          }} />
        <SelectableHorizontalBars title="Entregas por versão" description="Tasks únicas concluídas no intervalo, agrupadas pela versão registrada."
          action={periods?.control("delivery-by-version", "Entregas por versão")}
          parts={byVersion.versions.map(version => ({ name: version.version, value: version.items.length, color: "#197350" }))}
          onInspect={version => inspect("delivery-by-version", "Versão " + version, byVersion.versions.find(item => item.version === version)?.items ?? [])} />
      </Box>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap", mb: 1 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>Rastreabilidade das entregas</Typography>
        {periods?.control("delivery-trace", "Rastreabilidade das entregas")}
      </Stack>
      <TableContainer><Table size="small" aria-label="Rastreabilidade das entregas">
        <TableHead><TableRow><TableCell>Versão</TableCell><TableCell>Task / entrega</TableCell><TableCell>Tipo</TableCell>
          <TableCell>Conclusão Azure</TableCell><TableCell>Atendimentos</TableCell></TableRow></TableHead>
        <TableBody>
          {trace.delivered.map(item => <TableRow key={item.id}>
            <TableCell>{item.version}</TableCell><TableCell>#{item.id} · {item.title}</TableCell><TableCell>{item.type}</TableCell>
            <TableCell>{date(new Date(item.closedAt!))}</TableCell>
            <TableCell><Button size="small" onClick={() => inspect("delivery-trace", "Task " + item.id, [item])}>{item.ticketIds.length} vinculado(s)</Button></TableCell>
          </TableRow>)}
          {!trace.delivered.length && <TableRow><TableCell colSpan={5}>Nenhuma entrega com conclusão oficial e versão no intervalo selecionado.</TableCell></TableRow>}
        </TableBody>
      </Table></TableContainer>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2, lineHeight: 1.6 }}>
        {trace.withoutVersion.length} conclusão(ões) no intervalo sem versão.
        {" "}{inTraceRange(trace.missingDate).length} Task(s) concluída(s) sem data oficial e {inTraceRange(trace.inProgress).length} em andamento
        {periods ? " entre as vinculadas a chamados abertos no intervalo." : " no escopo selecionado."}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        Tasks Azure vinculadas aos tickets SIMER. A conclusão com versão no Azure não confirma a instalação no cliente.
      </Typography>
    </CardContent>
  </Card>;
}

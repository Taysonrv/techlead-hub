import { Box, Paper, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, Tabs, Typography, useTheme } from "@mui/material";
import { useId, useMemo, useState } from "react";
import { ContentState } from "./ContentState";
import { SelectableLines } from "./ExecutiveChartControls";
import { KpiCard } from "./KpiCard";
import { KpiGrid } from "./KpiGrid";

type Cell = string | number | null;
type ReportTable = { title: string; sheet: string; columns: string[]; rows: Cell[][]; count?: number; percentColumn?: number };
export type ManagementReportPreviewData = {
  records: number;
  basis: string;
  metrics: Array<{ label: string; value: string | number; detail?: string }>;
  timeline: { title: string; series: string[]; months: Array<{ month: string; values: number[] }> };
  tables: ReportTable[];
  details: ReportTable[];
  insights: Array<{ topic: string; finding: string; recommendation: string }>;
};

const number = new Intl.NumberFormat("pt-BR");
const percentage = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });

export function ManagementReportPreview({ report, accent }: { report: ManagementReportPreviewData; accent: string }) {
  const theme = useTheme();
  const palette = theme.palette.mode === "dark" ? ["#8ab6ff", "#55d8b3", "#f8b965", "#b7a4fa"] : ["#2862bc", "#087d69", "#ad6a09", "#7252ba"];
  const [selected, setSelected] = useState(0);
  const panelId = useId();
  const { timeline } = report;
  const series = timeline.series.map((name, index) => ({ name, key: "series" + index, color: palette[index % palette.length] }));
  const points = useMemo(() => timeline.months.slice(-18).map(month => ({
    month: month.month, label: monthName.format(new Date(month.month + "-01T00:00:00Z")),
    ...Object.fromEntries(month.values.map((value, index) => ["series" + index, value])),
  })), [timeline.months]);
  const tables = [...report.tables, ...report.details];
  const selectedTable = tables[selected];

  if (!report.records) return <ContentState kind="empty" title="Nenhum registro no recorte"
    description="Revise o período ou os filtros do card para consultar outro recorte." />;

  return <Stack spacing={2.2}>
    <KpiGrid sx={{ gap: 1.25, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" } }}>
      {report.metrics.map(metric => <KpiCard key={metric.label} appearance="neutral" density="compact" accent={accent}
        title={metric.label} value={typeof metric.value === "number" ? number.format(metric.value) : metric.value} subtitle={metric.detail} />)}
    </KpiGrid>
    <Paper variant="outlined" sx={{ minWidth: 0, borderRadius: 2, p: { xs: 1.4, sm: 2 } }}>
      <SelectableLines embedded title={timeline.title}
        description={report.basis + (timeline.months.length > points.length ? " A tela exibe os últimos 18 meses do recorte." : "")}
        data={points} series={series} />
    </Paper>
    {report.insights.length > 0 && <Box component="section">
      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 800, mb: 1 }}>Encaminhamentos</Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, gap: 1 }}>
        {report.insights.map(insight => <Paper key={insight.topic} variant="outlined" sx={{ p: 1.6, borderRadius: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{insight.topic}</Typography>
          <Typography variant="body2" sx={{ mt: .5 }}>{insight.finding}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{insight.recommendation}</Typography>
        </Paper>)}
      </Box>
    </Box>}
    {selectedTable && <Paper variant="outlined" sx={{ minWidth: 0, borderRadius: 2, overflow: "hidden" }}>
      <Tabs value={selected} onChange={(_, value: number) => setSelected(value)} variant="scrollable" scrollButtons="auto"
        allowScrollButtonsMobile aria-label="Análises do relatório" sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
        {tables.map((table, index) => <Tab key={table.sheet} label={table.sheet} id={panelId + "-tab-" + index}
          aria-controls={panelId + "-table-" + index} />)}
      </Tabs>
      <Box role="tabpanel" id={panelId + "-table-" + selected} aria-labelledby={panelId + "-tab-" + selected} sx={{ p: { xs: 1, sm: 1.6 } }}>
        <PreviewTable key={selectedTable.sheet} table={selectedTable} />
      </Box>
    </Paper>}
  </Stack>;
}

function PreviewTable({ table }: { table: ReportTable }) {
  const [page, setPage] = useState(0);
  const size = 8;
  const identifiers = new Set(["Chamado", "ID Azure", "Tarefa"]);
  const rowCount = table.count ?? table.rows.length;
  return <>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={.5} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", mb: .8 }}>
      <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 800 }}>{table.title}</Typography>
      {rowCount > table.rows.length && <Typography variant="caption" color="text.secondary">
        {number.format(table.rows.length)} de {number.format(rowCount)} linhas na prévia. Relação completa no Excel.
      </Typography>}
    </Stack>
    {table.rows.length ? <TableContainer sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.6 }}>
      <Table size="small" aria-label={table.title}>
        <TableHead><TableRow sx={{ bgcolor: "action.hover" }}>{table.columns.map(column =>
          <TableCell key={column} sx={{ whiteSpace: "nowrap", fontWeight: 800 }}>{column}</TableCell>)}</TableRow></TableHead>
        <TableBody>{table.rows.slice(page * size, (page + 1) * size).map((row, index) =>
          <TableRow key={index} hover>{row.map((value, column) => <TableCell key={column} sx={{ overflowWrap: "anywhere" }}>
            {typeof value === "number" ? column === table.percentColumn ? percentage.format(value) : identifiers.has(table.columns[column]) ? String(value) : number.format(value) : value ?? "—"}
          </TableCell>)}</TableRow>)}</TableBody>
      </Table>
    </TableContainer> : <ContentState kind="empty" title="Sem registros nesta análise" minHeight={105} />}
    {table.rows.length > size && <TablePagination component="div" count={table.rows.length} page={page} rowsPerPage={size}
      rowsPerPageOptions={[]} labelDisplayedRows={({ from, to, count }) => from + "–" + to + " de " + count}
      getItemAriaLabel={type => type === "next" ? "Próxima página" : "Página anterior"} onPageChange={(_, next) => setPage(next)} />}
  </>;
}

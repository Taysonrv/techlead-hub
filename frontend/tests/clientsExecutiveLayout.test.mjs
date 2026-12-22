import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";

const page=readFileSync(new URL("../src/pages/Clients.tsx",import.meta.url),"utf8");
const meeting=readFileSync(new URL("../src/components/ClientMeetingInsights.tsx",import.meta.url),"utf8");
const analytics=readFileSync(new URL("../src/utils/clientMeetingAnalytics.ts",import.meta.url),"utf8");
const periodFilter=readFileSync(new URL("../src/components/ClientPeriodFilter.tsx",import.meta.url),"utf8");
const header = page.slice(page.indexOf('<Box component="header"'), page.indexOf("<ClientMeetingInsights"));
const headerStyles = readFileSync(new URL("../src/pages/ClientsHeader.css", import.meta.url), "utf8");
const occurs=(source,phrase)=>source.split(phrase).length-1;

test("Clientes integra seções abertas e exportação no cabeçalho, sem apresentação separada",()=>{
 assert.equal(occurs(page,"<ClientMeetingInsights"),1);
 for(const title of ["Detalhamento operacional e histórico","Distribuições complementares da carteira","Demanda e recorrência","Entregas e desenvolvimento","Pendências e encaminhamentos","Conclusão executiva"])assert.ok(page.includes(title),title);
 for(const removed of ["<Accordion","presentationExpanded","requestFullscreen","presentationPage","Apresentar em tela cheia"])assert.ok(!page.includes(removed),removed);
 assert.ok(page.includes('<Button className="client-print-hidden"'));
 assert.equal(occurs(page,'"Exportar PDF"'),1);
});
test("não duplica gráfico de fluxo mensal nem usa os antigos PieCharts com legendas inconsistentes",()=>{
 assert.equal(occurs(page,"Evolução mensal de abertos, resolvidos e encerrados"),0);
 assert.ok(page.includes("<SelectableDonut"));
 assert.ok(page.includes("<SelectableHorizontalBars"));
 assert.equal(occurs(page,"function CompactPieTooltip"),0);
 assert.equal(occurs(page,"function ChartCard"),0);
 assert.equal(occurs(page,"function EmptyChart"),0);
});
test("PDF exporta a tela integrada sem isolar o antigo painel",()=>{
 assert.ok(page.includes("ticket.isWithSimer === true && (!selectedClient"));
 assert.ok(page.includes("overflow: visible !important;"));
 assert.ok(!page.includes("client-presentation-container"));
 assert.ok(!page.includes(":not(#client-export-content)"));
 assert.ok(!page.includes('selectedClient && (\n        <Card id="client-export-content"'));
});
test("pendências, gráficos e resoluções usam a mesma análise de período",()=>{
 assert.ok(analytics.includes("const pending = current.pendingInPeriod"));
 assert.ok(analytics.includes("pendingByOwner: group(pending"));
 assert.ok(analytics.includes("pendingByAge: group(pending"));
 assert.ok(analytics.includes('calculateTimestampSla(current.resolved, "solution")'));
 assert.ok(page.includes('measuredResolutions(analysisFor("average-solution").resolved.currentTickets)'));
 assert.ok(meeting.includes("clientMovementTimeline(analysisFor"));
});

test("categoria Bug não é inferida de uma Task Correção nem de rótulo de problema",()=>{
 const start=page.indexOf("function isBug(ticket: Ticket)");
 const end=page.indexOf("function taskStatusGroup",start);
 assert.ok(start>=0&&end>start);
 const implementation=page.slice(start,end);
 assert.ok(implementation.includes('normalize(ticket.category)==="bug"'));
 assert.ok(!implementation.includes("workItemType"));
 assert.ok(!implementation.includes("erro de sistema"));
});

test("tempo de solução não é inflado pela data posterior de encerramento",()=>{
 assert.ok(page.includes("ticket.resolvedDate || ticket.closedDate"));
 assert.ok(page.includes("solvedInPeriod.averageMinutes"));
});

test("cliente é a seleção primária, filtros avançados recolhíveis, consulta pública removida",()=>{
 assert.ok(page.includes("<Autocomplete"));
 assert.ok(page.includes('noOptionsText="Nenhum cliente da carteira encontrado"'));
 assert.ok(page.includes('aria-controls="clients-advanced-filters"'));
 assert.ok(page.includes("<Collapse in={advancedFiltersOpen} unmountOnExit>"));
 assert.ok(page.includes("Limpar filtros adicionais"));
 assert.ok(!page.includes("<PublicClientEnrichment"));
 assert.ok(!page.includes('from "../components/PublicIntegrations"'));
});
test("qualidade de atendimento aparece em quatro cards e não em chips de métricas",()=>{
 const metricComponent=readFileSync(new URL("../src/components/ClientMeetingInsights.tsx",import.meta.url),"utf8");
 for(const label of ["SLA de solução","Resolução no primeiro contato","Satisfação do cliente (CSAT)","Tickets reabertos no período"]){
  assert.ok(metricComponent.includes('title: "'+label),label);
 }
 assert.ok(!metricComponent.includes('<Chip size="small" variant="outlined" label={"Primeiro contato:'));
 assert.ok(metricComponent.includes('percentage(csat.percentage)'));
});

test("CSAT e primeiro contato possuem trilha completa do Movidesk ao card",()=>{
 const snapshot=readFileSync(new URL("../../backend/src/controllers/DashboardController.ts",import.meta.url),"utf8");
 const importer=readFileSync(new URL("../../backend/src/services/MovideskJsonImportService.ts",import.meta.url),"utf8");
 const audit=readFileSync(new URL("../src/utils/clientMeetingAnalytics.ts",import.meta.url),"utf8");
 assert.ok(snapshot.includes("satisfactionDate:"));
 assert.ok(snapshot.includes("resolvedInFirstCall:"));
 assert.ok(snapshot.includes("reopenedDate:"));
 assert.ok(importer.includes('typeof row.resolvedInFirstCall === "boolean"'));
 assert.ok(audit.includes('const firstCallMeasured = current.resolved.filter'));
 assert.ok(audit.includes('summarizeSurveys(valid, bounds)'));
 assert.ok(audit.includes('inRange(ticket.reopenedDate)'));
});

test("período geral fica no cabeçalho e escolhas locais permitem voltar a ele",()=>{
 assert.ok(header.includes("periods.generalControl"));
 assert.ok(header.includes("formatCoordinationRange(periods.general)"));
 assert.ok(page.includes('periods.control("client-table"'));
 assert.ok(periodFilter.includes('<MenuItem value="global">Período geral</MenuItem>'));
 assert.ok(periodFilter.includes('displayPrint: "block"'));
 assert.ok(page.includes("Mais filtros"));
 assert.ok(page.includes("Limpar filtros da carteira"));
});
test("indicadores da reunião reutilizam KpiCard com detalhe e filtro por card",()=>{
 assert.ok(meeting.includes('import { KpiCard } from "./KpiCard"'));
 assert.ok(meeting.includes("footer={periods.control(key, title)}"));
 assert.ok(meeting.includes("inspect(key, title, tickets)"));
 const shared=readFileSync(new URL("../src/components/KpiCard.tsx",import.meta.url),"utf8");
 assert.ok(shared.includes("InfoOutlined"));
 assert.ok(shared.includes("StarBorderRounded"));
 assert.ok(shared.includes('event.stopPropagation()'));
});

test("indicadores de SLA mantêm a régua visual do Dashboard",()=>{
 assert.ok(meeting.includes("value >= 90 ? semanticChartColors.positive"));
 assert.ok(meeting.includes("value >= 80 ? semanticChartColors.attention : semanticChartColors.overdue"));
 assert.ok(meeting.includes("accent: slaAccent(response.percentage)"));
 assert.ok(meeting.includes("accent: slaAccent(solution.percentage)"));
 assert.ok(meeting.includes('metadata={{ source: "Movidesk"'));
});
test("Clientes separa ações e filtros no mesmo cabeçalho e mantém o período no PDF", () => {
 const toolbar = header.indexOf('className="clients-header-toolbar"');
 assert.ok(toolbar > 0);
 const summary = header.slice(0, toolbar);
 const filters = header.slice(toolbar);
 assert.ok(summary.includes("Consultar implantação"));
 assert.ok(summary.includes("Exportar PDF"));
 assert.ok(summary.includes('displayPrint: "inline"'));
 assert.ok(!summary.includes("periods.generalControl"));
 assert.match(filters, /<Autocomplete\s+id="clients-client-selector"[\s\S]*?label=\{source\.phase==="implementation"\?"Cliente em implantação":"Cliente em produção"\}/);
 assert.ok(summary.includes("source.picker"));
 assert.ok(filters.includes("periods.generalControl"));
 assert.ok(filters.includes("Mais filtros"));
 assert.equal(occurs(header, "periods.generalControl"), 1);
 assert.equal(occurs(header, "formatCoordinationRange(periods.general)"), 1);
});

test("o cabeçalho se adapta à largura disponível e limita a busca por cliente", () => {
 assert.match(headerStyles, /grid-template-columns:\s*minmax\(0, 620px\)/);
 assert.match(headerStyles, /@container clients-header[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\);/);
 assert.match(headerStyles, /\.clients-header-actions \.MuiButton-root[\s\S]*?white-space:\s*nowrap/);
});

test("encerramento possui largura legível e contexto sem misturar resolução com fechamento",()=>{
 assert.ok(page.includes('className="clients-closure-summary"'));
 assert.ok(page.includes('md: "minmax(280px,360px) minmax(0,1fr)"'));
 assert.ok(!page.includes('maxWidth:440'));
 assert.ok(page.includes('A resolução e o encerramento podem ocorrer em datas diferentes'));
 assert.ok(meeting.includes('Cobertura das medições'));
 assert.ok(meeting.includes('Tickets pela data de resolução'));
});

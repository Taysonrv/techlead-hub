import { HubToast } from "../../components/HubToast";
import { useMemo, useState } from "react";
import { Alert, Box, Button, Dialog, Stack, Typography } from "@mui/material";
import {
  ChevronLeftRounded,
  ChevronRightRounded,
  ContentCopyOutlined,
  FileDownloadOutlined,
  PresentToAllOutlined,
  RefreshRounded,
} from "@mui/icons-material";
import { useFilters } from "../../context/FiltersContext";
import { useTicketSnapshot } from "../../hooks/useTicketSnapshot";
import { portfolioLabels } from "../../utils/portfolio";
import { buildTeamResults, localDateKey, teamPeriodRange } from "../../utils/teamResultsAnalytics";
import { interval as indicatorInterval, type Feed, type Filters } from "./model";
import { FilterFields } from "./FilterFields";
import { clearDimensions, choices, operationalRows, matches } from "./filterOptions";
import type { Portfolio } from "../../utils/portfolio";
import { ContentState } from "../../components/ContentState";
import { ClientDeliveryInsights } from "../../components/ClientDeliveryInsights";
import { Overview } from "../team/Overview";
import { PortfolioAnalysis, Quality, TeamAnalysis } from "../team/Analysis";
import { Details, type Detail } from "../team/Details";
import { interval, pct, type Ticket } from "../team/shared";
import "../team/layout.css";

const chapters = ["Resumo", "Qualidade operacional", "Equipe", "Carteira", "Entregas"];
const wrap = { flexWrap: "wrap", alignItems: "center", gap: 1 } as const;

type Props = {
  feed?: Feed | null;
  filters: Filters;
  setFilters: (next: Filters) => void;
  chapter: number;
  reload: () => void;
};
export default function Operations({ feed, filters: shared, setFilters, chapter: active, reload }: Props) {
  const { portfolio, setPortfolio } = useFilters();
  // Os clientes de implantação não devem restringir os quadros oficiais de produção.
  const [other, setOther] = useState(clearDimensions);
  const filters = portfolio === "production" ? shared : { ...shared, ...other };
  const { cliente, equipe, responsavel } = filters;
  const snapshot = useTicketSnapshot<Ticket>(portfolio);
  const [frozen, freeze] = useState<typeof snapshot | null>(null);
  const { data, updatedAt, checkedAt, error, loading } = frozen ?? snapshot;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notice, notify] = useState("");
  const [chapter, step] = useState(active);
  const [pair, compareOwners] = useState<string[]>([]);
  const time = useMemo(() => updatedAt ?? new Date(checkedAt), [updatedAt, checkedAt]);
  const today = feed?.position.slice(0, 10) || localDateKey(new Date(checkedAt));
  const { current, previous } = indicatorInterval(today, filters, feed?.holidays);
  const { from, to } = current;
  const period = filters.period;
  const prevFrom = previous?.from;
  const prevTo = previous?.to;
  const comparisonRange = useMemo(
    () =>
      prevFrom && prevTo
        ? teamPeriodRange("custom", prevFrom, prevTo, new Date(today + "T12:00:00-03:00"))
        : null,
    [prevFrom, prevTo, today],
  );
  const range = useMemo(
    () => teamPeriodRange("custom", from, to, new Date(today + "T12:00:00-03:00")),
    [from, to, today],
  );
  const rows = useMemo(
    () =>
      operationalRows(
        (data ?? []).filter((t) => t.isWithSimer === true && t.ticketType === 2),
        feed,
      ),
    [data, feed],
  );
  const options = useMemo(() => choices(rows), [rows]);
  const scope = useMemo(
    () => rows.filter((t) => matches(t, { cliente, equipe, responsavel })).map((t) => t.ticket),
    [rows, cliente, equipe, responsavel],
  );
  const results = useMemo(
    () => (range && scope.length ? buildTeamResults(scope, range.start, range.end, comparisonRange) : null),
    [range, scope, comparisonRange],
  );
  const context = [
    portfolioLabels[portfolio],
    range && interval(range.start, range.end),
    ...cliente,
    ...equipe,
    ...responsavel,
  ]
    .filter(Boolean)
    .join(" · ");
  const readAt = time.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
  const compare = results && interval(results.comparison.previousStart, results.comparison.previousEnd);
  const partial = range && localDateKey(range.end) === localDateKey(new Date(checkedAt));
  function patch(changes: Partial<Filters>) {
    compareOwners([]);
    setDetail(null);
    const next = { ...filters, ...changes };
    if (portfolio === "production") setFilters(next);
    else {
      setOther({ cliente: next.cliente, equipe: next.equipe, responsavel: next.responsavel });
      setFilters({ ...next, cliente: shared.cliente, equipe: shared.equipe, responsavel: shared.responsavel });
    }
  }
  function reset() {
    patch(clearDimensions());
  }
  async function copy() {
    if (!results) return;
    const { opened, resolved, pendingOpened, backlog, stopped, comparison, responseSla, solutionSla, csat } =
      results;
    try {
      await navigator.clipboard.writeText(
        [
          "Resultados da Equipe · " + context,
          "Consulta em " +
            readAt +
            " (Brasília)" +
            (partial ? " · dia em andamento" : "") +
            (error ? " · " + error : ""),
          opened.length +
            " abertos · " +
            resolved.length +
            " resolvidos · " +
            pendingOpened.length +
            " entradas ainda pendentes",
          comparisonRange
            ? "Comparação com " +
              compare +
              " · " +
              comparison.opened +
              " abertos e " +
              comparison.resolved +
              " resolvidos"
            : "Sem período comparável",
          "Backlog atual de " + backlog.length + " chamados, incluindo " + stopped.length + " parados",
          "SLA de primeira resposta " + pct(responseSla.percentage) + " (" + responseSla.measured + " medidos)",
          "SLA de solução " + pct(solutionSla.percentage) + " (" + solutionSla.measured + " medidos)",
          "CSAT " + pct(csat.percentage) + " (" + csat.measured + " respostas)",
        ].join("\n"),
      );
      notify("Resumo copiado.");
    } catch {
      notify("Não foi possível copiar. Verifique a permissão da área de transferência.");
    }
  }
  const inspect = (title: string, rows: Ticket[]) => setDetail({ title, tickets: rows });
  const chartScope = JSON.stringify([
    portfolio,
    period,
    from,
    to,
    responsavel,
    cliente,
    equipe,
    range && interval(range.start, range.end),
  ]);
  const content = results &&
    range && [
      <Overview
        key={"overview" + chartScope}
        presenting={!!frozen}
        results={results}
        inspect={inspect}
        asOf={time}
      />,
      <Quality key={"quality" + chartScope} results={results} inspect={inspect} />,
      <TeamAnalysis
        key={"team" + chartScope}
        results={results}
        inspect={inspect}
        scope={scope}
        range={range}
        selected={pair}
        onSelect={compareOwners}
      />,
      <PortfolioAnalysis key={"portfolio" + chartScope} results={results} inspect={inspect} />,
      <Box key={"delivery" + chartScope} id="team-results-deliveries">
        <ClientDeliveryInsights
          tickets={scope}
          start={range.start}
          end={range.end}
          teamRange={{ startDate: localDateKey(range.start), endDate: localDateKey(range.end) }}
          compareWith={comparisonRange ?? undefined}
          onShowTickets={(title, ids, _key, taskCount) => {
            const keys = new Set(ids);
            setDetail({ title, tickets: scope.filter((t) => keys.has(t.id)), taskCount });
          }}
        />
      </Box>,
    ];
  const detailDrawer = detail && (
    <Details detail={detail} context={context} portfolio={portfolio} close={() => setDetail(null)} />
  );
  const comparisonNote = (
    <Typography variant="body2" color="text.secondary">
      {comparisonRange ? "Comparação com " + compare : "Sem período comparável"}
      {partial && " · dia atual em andamento"}
    </Typography>
  );
  const warning = error && data && <Alert severity="warning">{error}</Alert>;
  if (frozen && content)
    return (
      <>
        <Dialog
          className="team-show"
          fullScreen
          open
          sx={{ zIndex: (theme) => theme.zIndex.drawer - 1 }}
          aria-labelledby="team-slide"
          slotProps={{
            paper: {
              sx: {
                bgcolor: "background.default",
                backgroundImage: "none",
                borderRadius: 0,
                border: 0,
                maxWidth: "100vw",
                maxHeight: "100dvh",
              },
            },
          }}
          onClose={() => freeze(null)}
          onKeyDown={(e) => {
            if (
              detail ||
              e.altKey ||
              e.ctrlKey ||
              e.metaKey ||
              (e.target as HTMLElement).closest("input,textarea,[role=combobox],[role=listbox],[role=menu]")
            )
              return;
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              step((i) => Math.min(chapters.length - 1, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1))));
            }
          }}
        >
          <Stack
            direction="row"
            sx={{
              ...wrap,
              justifyContent: "space-between",
              px: 3,
              py: 1.5,
              borderBottom: 1,
              borderColor: "divider",
              bgcolor: "background.paper",
            }}
          >
            <Box sx={{ flex: "1 1 300px", minWidth: 0, overflowWrap: "anywhere" }}>
              <Typography id="team-slide" variant="h6" aria-live="polite" sx={{ fontWeight: 900 }}>
                Resultados da Equipe · {chapters[chapter]}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {context} · Consulta fixada em {readAt}
              </Typography>
            </Box>
            <Stack direction="row" sx={wrap}>
              <Button disabled={!chapter} startIcon={<ChevronLeftRounded />} onClick={() => step(chapter - 1)}>
                Anterior
              </Button>
              <strong>
                {chapter + 1} / {chapters.length}
              </strong>
              <Button
                disabled={chapter === chapters.length - 1}
                endIcon={<ChevronRightRounded />}
                onClick={() => step(chapter + 1)}
              >
                Próxima
              </Button>
              <Button variant="outlined" onClick={() => freeze(null)}>
                Sair · Esc
              </Button>
            </Stack>
          </Stack>
          <Box sx={{ bgcolor: "divider", height: 3, flexShrink: 0 }} aria-hidden>
            <Box
              sx={{
                bgcolor: "primary.main",
                height: "100%",
                width: ((chapter + 1) / chapters.length) * 100 + "%",
              }}
            />
          </Box>
          <Box key={chapter} sx={{ overflowY: "auto", flex: 1, p: { xs: 1.5, md: 3 } }}>
            <Stack
              spacing={2.5}
              sx={{
                mx: "auto",
                maxWidth: 1680,
                "& [data-kpi-grid] > .MuiCard-root": { height: "auto", minHeight: { md: 146 } },
                "& [data-kpi-grid] .MuiTypography-body2": { fontSize: { lg: "1rem" } },
                "& [data-kpi-grid] .MuiTypography-caption": { fontSize: { lg: ".9rem" } },
                "& .MuiTableCell-root": { py: 1 },
                "& .MuiTypography-body2, & .MuiButton-root": { fontSize: { lg: "1rem" } },
              }}
            >
              {warning}
              {chapter === 0 && comparisonNote}
              {content[chapter]}
            </Stack>
          </Box>
        </Dialog>
        {detailDrawer}
      </>
    );
  return (
    <Stack className="team-results" spacing={2}>
      <div className="si team-controls">
        <div className="si-toolbar">
          <label>
            Carteira
            <select
              value={portfolio}
              onChange={(e) => {
                reset();
                setOther(clearDimensions());
                setPortfolio(e.target.value as Portfolio);
              }}
            >
              {Object.entries(portfolioLabels).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <FilterFields {...{ current, today, options, filters, patch }} />
          <div className="si-period-info">
            <small>{context}</small>
            <small className="si-fresh">Atendimentos públicos · Consulta em {readAt} (Brasília)</small>
          </div>
        </div>
      </div>
      <Stack className="team-caption" direction="row" sx={{ ...wrap, justifyContent: "space-between" }}>
        <Typography variant="h6" sx={{ fontWeight: 800 }}>
          {chapters[active]} · {portfolioLabels[portfolio]}
        </Typography>
        <Stack className="team-controls" direction="row" sx={wrap}>
          <Button
            disabled={loading}
            onClick={() => {
              snapshot.refresh();
              reload();
            }}
            startIcon={<RefreshRounded />}
          >
            {loading ? "Atualizando" : "Atualizar"}
          </Button>
          <Button disabled={!results} onClick={copy} startIcon={<ContentCopyOutlined />}>
            Copiar resumo
          </Button>
          <Button
            variant="outlined"
            disabled={!results}
            onClick={() => window.print()}
            startIcon={<FileDownloadOutlined />}
          >
            Exportar PDF
          </Button>
          <Button
            variant="contained"
            disabled={!results || loading}
            startIcon={<PresentToAllOutlined />}
            onClick={() => {
              step(active);
              freeze(snapshot);
            }}
          >
            Apresentar
          </Button>
        </Stack>
      </Stack>
      <Typography className="team-print" sx={{ display: "none", displayPrint: "block" }}>
        Indicadores do Suporte · {context} · Consulta em {readAt}
      </Typography>
      {warning}
      {!range ? (
        <Alert severity="warning">
          Informe datas válidas até hoje, com a data inicial igual ou anterior à final.
        </Alert>
      ) : !data ? (
        <ContentState
          kind={loading ? "loading" : "error"}
          description={error ?? undefined}
          onRetry={snapshot.refresh}
        />
      ) : !content ? (
        <ContentState
          kind="empty"
          title="Nenhum atendimento público para estes filtros"
          description="Confira a carteira, o responsável e o cliente."
          onEmptyAction={reset}
        />
      ) : (
        content.map((node, i) => (
          <Box
            component="section"
            key={chapters[i]}
            hidden={active !== i}
            sx={{ minWidth: 0, displayPrint: "block" }}
          >
            <Stack direction="row" sx={{ ...wrap, justifyContent: "space-between", mb: 1.25 }}>
              <Typography variant="h6" sx={{ fontWeight: 850, display: "none", displayPrint: "block" }}>
                {chapters[i]}
              </Typography>
              {i === 0 && comparisonNote}
            </Stack>
            {node}
          </Box>
        ))
      )}
      {detailDrawer}
      <HubToast message={notice} onClose={() => notify("")} />
    </Stack>
  );
}

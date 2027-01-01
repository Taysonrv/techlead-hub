import { lazy, Suspense, useEffect, useMemo, useState, useRef } from "react";
import { Alert, Button, Dialog, Tooltip, useTheme, LinearProgress } from "@mui/material";
import {
  CloseRounded,
  ChevronLeftRounded,
  ChevronRightRounded,
  InfoOutlined,
  RefreshRounded,
  DateRangeRounded,
  ScheduleRounded,
} from "@mui/icons-material";
import { api } from "../../services/api";
import { initial, interval, date, label, measures, type Filters, type Feed, type Step } from "./model";
import { Scope, metric, type Selection, type Card } from "./presentation";
import { Panel } from "./Panels";
import { Details } from "./Details";
import "./indicators.css";
import { HoverHint } from "./HoverHint";

import { FilterFields } from "./FilterFields";
import { indicatorOptions } from "./filterOptions";
const Operations = lazy(() => import("./Operations"));
const sections = [
  ["", "Indicadores"],
  ["operacao", "Operação"],
  ["qualidade", "Qualidade"],
  ["equipe", "Equipe"],
  ["carteira", "Carteira"],
  ["entregas", "Entregas"],
] as const;
const volume: Card[] = ["open", "done", "back", "flow", "customers", "categories", "agents"];
const quality: Card[] = ["sla", "resp", "ef", "csat"];
function Dashboard({
  feed,
  reload,
  filters,
  setFilters,
}: {
  feed: Feed;
  reload: () => void;
  filters: Filters;
  setFilters: (next: Filters) => void;
}) {
  const dark = useTheme().palette.mode === "dark";

  const [listOnly, setListOnly] = useState(false);
  const [zoom, setZoom] = useState<Card | null>(null);
  const [selection, setSelection] = useState<Selection>();
  const [steps, setSteps] = useState<Partial<Record<Card, Step>>>({});
  const [order, setOrder] = useState("Ordem alfabética");
  const table = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const today = feed.position.slice(0, 10);
  const options = useMemo(() => indicatorOptions(feed), [feed]);
  const cards = [...volume, ...quality];
  const zoomIndex = zoom ? cards.indexOf(zoom) : -1;
  function navigateCard(index: number) {
    setListOnly(false);
    setSelection(undefined);
    setZoom(cards[index]);
    if (table.current?.parentElement) table.current.parentElement.scrollTop = 0;
  }
  const { current, previous, vs } = useMemo(
    () => interval(today, filters, feed.holidays),
    [today, filters, feed],
  );
  const calculate = useMemo(() => measures(feed, filters), [feed, filters]);
  const s = useMemo(() => calculate(current), [calculate, current]);
  const prev = useMemo(() => (previous ? calculate(previous) : null), [calculate, previous]);
  const patch = (f: Partial<Filters>) => {
    setSelection(undefined);
    setFilters({ ...filters, ...f });
  };
  const reset = () => {
    setSelection(undefined);
    setListOnly(false);
    setZoom(null);
    requestAnimationFrame(() => origin.current?.focus({ preventScroll: true }));
  };
  const band = (full: boolean) => (
    <div className="si-toolbar">
      <FilterFields {...{ filters, options, today, current, patch }} />
      <div className="si-period-info">
        <small>
          <DateRangeRounded fontSize="inherit" />
          {label(current)}
          {previous && ". Comparação com " + label(previous)}.
        </small>
        {full ? (
          <small
            className="si-position"
            data-hint={"Movidesk, posição de " + date(today) + " às " + feed.position.slice(11, 16)}
          >
            <ScheduleRounded fontSize="inherit" /> {date(today)} às {feed.position.slice(11, 16)}
          </small>
        ) : (
          <div className="si-fresh">
            <small>
              <ScheduleRounded fontSize="inherit" /> Movidesk, posição de {date(today)} às{" "}
              {feed.position.slice(11, 16)}
            </small>
            {!!feed.warnings.length && (
              <Tooltip title={feed.warnings.join(" ")}>
                <button aria-label="Conferir cobertura dos dados" className="si-red">
                  <InfoOutlined fontSize="small" />
                </button>
              </Tooltip>
            )}
            <button aria-label="Atualizar indicadores" data-hint="Atualizar indicadores" onClick={reload}>
              <RefreshRounded fontSize="small" />
            </button>
          </div>
        )}
      </div>
      {full && (
        <div className="si-pages">
          <button
            aria-label="Quadro anterior"
            data-hint="Quadro anterior"
            disabled={zoomIndex === 0}
            onClick={() => navigateCard(zoomIndex - 1)}
          >
            <ChevronLeftRounded fontSize="small" />
          </button>
          <span aria-live="polite">
            {zoomIndex + 1} / {cards.length}
          </span>
          <button
            aria-label="Próximo quadro"
            data-hint="Próximo quadro"
            disabled={zoomIndex === cards.length - 1}
            onClick={() => navigateCard(zoomIndex + 1)}
          >
            <ChevronRightRounded fontSize="small" />
          </button>
        </div>
      )}
      {full && (
        <button className="si-close" aria-label="Fechar detalhamento" onClick={reset}>
          <CloseRounded />
        </button>
      )}
    </div>
  );
  const panel = (card: Card, full = false) => {
    const show = (value?: Selection) => {
      if (!full) {
        origin.current = document.activeElement as HTMLElement;
        setZoom(card);
      }
      setSelection(value && value.name !== selection?.name ? value : undefined);
      if (value && (card === "back" || window.matchMedia("(max-width: 899px)").matches)) {
        requestAnimationFrame(() => {
          const root = table.current?.parentElement;
          if (!root || !table.current) return;
          const top = root.querySelector(".si-toolbar")!.getBoundingClientRect().bottom;
          root.scrollTop += table.current.getBoundingClientRect().top - top - 8;
        });
      }
    };
    return (
      <Scope.Provider
        key={card}
        value={{
          select: (item) => show({ ...item, kind: item.kind ?? metric(card) }),
          selected: full ? selection?.name : undefined,
        }}
      >
        <Panel
          card={card}
          zoom={full}
          s={s}
          previous={prev}
          vs={vs}
          expand={() => show()}
          calculate={calculate}
          step={steps[card] ?? "month"}
          setStep={(step) => {
            setSelection(undefined);
            setSteps({ ...steps, [card]: step });
          }}
          order={order}
          setOrder={setOrder}
        />
      </Scope.Provider>
    );
  };
  const style = "si " + (dark ? "si-dark" : "");
  return (
    <>
      <div className={style}>
        <HoverHint />
        {band(false)}
        <h2>Volume e demanda</h2>
        <div className="si-main">{volume.map((c) => panel(c))}</div>
        <h2>Qualidade e desempenho</h2>
        <div className="si-main">{quality.map((c) => panel(c))}</div>
      </div>
      <Dialog
        fullScreen
        slotProps={{ paper: { sx: { maxWidth: "100vw", maxHeight: "100dvh", border: 0, borderRadius: 0 } } }}
        open={!!zoom}
        onClose={reset}
        transitionDuration={0}
        aria-label="Indicador expandido"
      >
        {zoom && (
          <div
            className={
              style + " si-zoom " + (zoom === "back" ? "si-backpage" : "") + (listOnly ? " si-list-only" : "")
            }
          >
            <HoverHint />
            {band(true)}
            {panel(zoom, true)}
            <div className="si-result" ref={table}>
              <Details
                key={
                  JSON.stringify(filters) + zoom + (selection?.kind ?? metric(zoom)) + (selection?.name ?? "")
                }
                s={s}
                kind={selection?.kind ?? metric(zoom)}
                selection={selection}
                listOnly={listOnly}
                toggleList={() => {
                  setListOnly(!listOnly);
                  table.current?.parentElement?.scrollTo({ top: 0 });
                }}
                clear={() => setSelection(undefined)}
              />
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
export default function Indicators({
  section,
  onSection,
}: { section?: string | null; onSection?: (value: string) => void } = {}) {
  const active = Math.max(
    0,
    sections.findIndex(([key]) => key === section),
  );
  const [filters, setFilters] = useState<Filters>(() => (active ? { ...initial, period: "week" } : initial));
  const nav = useRef<HTMLElement>(null);
  const [feed, setFeed] = useState<Feed | null>();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const reload = () => setVersion((v) => v + 1);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void api
      .get<Feed | null>("/support-indicators", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setFeed(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [version]);
  return (
    <>
      <nav ref={nav} className="si-nav" aria-label="Indicadores do Suporte">
        {sections.map(([key, title], i) => (
          <button
            key={key}
            aria-current={active === i ? "page" : undefined}
            onClick={() => {
              onSection?.(key);
              nav.current?.closest("main")?.scrollTo({ top: 0 });
            }}
          >
            {title}
          </button>
        ))}
      </nav>
      {loading && <LinearProgress />}
      {active > 0 ? (
        <Suspense fallback={<LinearProgress />}>
          <Operations
            feed={feed}
            filters={filters}
            setFilters={setFilters}
            chapter={active - 1}
            reload={reload}
          />
        </Suspense>
      ) : (
        <>
          {(failed || (!loading && !feed)) && (
            <Alert severity="warning" action={<Button onClick={reload}>Tentar novamente</Button>}>
              {failed
                ? "Não foi possível carregar os indicadores."
                : "Nenhuma sincronização do Movidesk encontrada."}
            </Alert>
          )}
          {feed && <Dashboard feed={feed} reload={reload} filters={filters} setFilters={setFilters} />}
        </>
      )}
    </>
  );
}

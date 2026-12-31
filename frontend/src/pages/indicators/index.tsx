import { useEffect, useMemo, useState, useRef } from "react";
import {
  Alert,
  Button,
  Dialog,
  Menu,
  MenuItem,
  Checkbox,
  Tooltip,
  useTheme,
  LinearProgress,
} from "@mui/material";
import {
  CloseRounded,
  ExpandMoreRounded,
  InfoOutlined,
  RefreshRounded,
  DateRangeRounded,
  FilterAltOffRounded,
  QueryStatsRounded,
  ScheduleRounded,
} from "@mui/icons-material";
import { api } from "../../services/api";
import {
  initial,
  interval,
  date,
  label,
  measures,
  periods,
  type Filters,
  type Feed,
  type Period,
  type Step,
} from "./model";
import { Scope, metric, type Selection, type Card } from "./presentation";
import { Panel } from "./Panels";
import { Details } from "./Details";
import "./indicators.css";

function Multiple({
  name,
  options,
  selected,
  change,
}: {
  name: string;
  options: string[];
  selected: string[];
  change: (v: string[]) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        className="si-multi"
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
      >
        {name}
        <b title={selected.join(", ")}>
          {selected.length === 1
            ? selected[0]
            : selected.length
              ? selected.length + " selecionados"
              : name === "Equipe"
                ? "Todas"
                : "Todos"}
        </b>
        <ExpandMoreRounded fontSize="inherit" />
      </button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {["", ...options].map((v) => (
          <MenuItem
            dense
            key={v}
            onClick={() =>
              change(!v ? [] : selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
            }
          >
            <Checkbox size="small" checked={v ? selected.includes(v) : !selected.length} />
            {v || "Todas as opções"}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
const volume: Card[] = ["open", "done", "back", "flow", "customers", "categories", "agents"];
const quality: Card[] = ["sla", "resp", "ef", "csat"];
function Dashboard({ feed, reload }: { feed: Feed; reload: () => void }) {
  const dark = useTheme().palette.mode === "dark";
  const [filters, setFilters] = useState<Filters>(initial);
  const [zoom, setZoom] = useState<Card | null>(null);
  const [selection, setSelection] = useState<Selection>();
  const [steps, setSteps] = useState<Partial<Record<Card, Step>>>({});
  const [order, setOrder] = useState("Ordem alfabética");
  const table = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const today = feed.position.slice(0, 10);
  const options = useMemo(() => {
    const tickets = feed.tickets.filter((t) => t.conta_indicador);
    const unique = (v: string[]) =>
      Array.from(new Set(v.filter(Boolean))).sort((a, b) => a.localeCompare(b, "pt-BR"));
    return {
      cliente: unique(tickets.map((r) => r.cliente)),
      equipe: unique(tickets.map((r) => r.equipe)),
      responsavel: unique([...tickets.map((r) => r.responsavel), ...feed.apont_ticket.map((a) => a.pessoa)]),
    };
  }, [feed]);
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
    setZoom(null);
    requestAnimationFrame(() => origin.current?.focus({ preventScroll: true }));
  };
  const band = (full: boolean) => (
    <div className="si-toolbar">
      {!full && (
        <strong>
          <QueryStatsRounded fontSize="small" />
          Indicadores
        </strong>
      )}
      <label>
        Período
        <select value={filters.period} onChange={(e) => patch({ period: e.target.value as Period })}>
          {Object.entries(periods).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {(filters.period === "dia"
        ? (["dia"] as const)
        : filters.period === "custom"
          ? (["de", "ate"] as const)
          : []
      ).map((k) => (
        <label key={k}>
          {k === "dia" ? "Data" : k === "de" ? "De" : "Até"}
          <input
            type="date"
            min="2025-01-01"
            max={today}
            value={filters[k] || (k === "ate" ? current.to : current.from)}
            onChange={(e) => patch({ [k]: e.target.value })}
          />
        </label>
      ))}
      {(["cliente", "equipe", "responsavel"] as const).map((k, i) => (
        <Multiple
          key={k}
          name={["Cliente", "Equipe", "Responsável"][i]}
          options={options[k]}
          selected={filters[k]}
          change={(v) => patch({ [k]: v })}
        />
      ))}
      <button className="si-clear" onClick={() => patch({ cliente: [], equipe: [], responsavel: [] })}>
        <FilterAltOffRounded fontSize="inherit" /> Limpar filtros
      </button>
      <div className="si-period-info">
        <small>
          <DateRangeRounded fontSize="inherit" />
          {label(current)}
          {previous && ". Comparação com " + label(previous)}.
        </small>
        {!full && (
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
            <button aria-label="Atualizar indicadores" title="Atualizar indicadores" onClick={reload}>
              <RefreshRounded fontSize="small" />
            </button>
          </div>
        )}
      </div>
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
      if (card === "back" && value)
        requestAnimationFrame(() => table.current?.scrollIntoView({ block: "start" }));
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
          <div className={style + " si-zoom " + (zoom === "back" ? "si-backpage" : "")}>
            {band(true)}
            {panel(zoom, true)}
            <div className="si-result" ref={table}>
              <Details
                key={(selection?.kind ?? metric(zoom)) + (selection?.name ?? "")}
                s={s}
                kind={selection?.kind ?? metric(zoom)}
                selection={selection}
                clear={() => setSelection(undefined)}
              />
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
export default function Indicators() {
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
      {loading && <LinearProgress />}
      {(failed || (!loading && !feed)) && (
        <Alert severity="warning" action={<Button onClick={reload}>Tentar novamente</Button>}>
          {failed
            ? "Não foi possível carregar os indicadores."
            : "Nenhuma sincronização do Movidesk encontrada."}
        </Alert>
      )}
      {feed && <Dashboard feed={feed} reload={reload} />}
    </>
  );
}

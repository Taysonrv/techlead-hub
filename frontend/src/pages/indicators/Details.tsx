import { DownloadOutlined, UnfoldMoreRounded, UnfoldLessRounded } from "@mui/icons-material";
import { exportTableToExcel } from "../../components/ExportTicketsButton";
import { normalizeLabel, personLabels } from "./filterOptions";
import { useMemo, useState, useRef, useLayoutEffect } from "react";
import { date, label, minutes, records, type Metric, type Row, type Summary } from "./model";
import { nf, type Selection } from "./presentation";

const fields = {
  ticket: "Número",
  assunto: "Assunto",
  cliente: "Cliente",
  modulo: "Módulo",
  servico: "Serviço",
  categoria: "Categoria",
  urgencia: "Urgência",
  equipe: "Equipe",
  responsavel: "Responsável",
  status: "Status",
  justificativa: "Justificativa",
  aberto_em: "Aberto em",
  resolvido_em: "Resolvido em",
  fechado_em: "Fechado em",
  movimento: "Movimento",
  idade: "Idade (dias)",
  controle: "Com quem está",
  desde: "Desde",
  sla_solucao: "SLA",
  sla_resposta: "SLA",
  sla_h: "Prazo",
  usado_h: "Tempo usado",
  atraso_h: "Passou do prazo",
  venceu_com: "Venceu com",
  prazo_resp_h: "Prazo da resposta",
  resposta_h: "Tempo até responder",
  nota: "Nota",
  avaliado: "Avaliado em",
  reaberto: "Reaberto em",
  por: "Reaberto por",
  minutos: "Horas apontadas",
  apontou: "Quem apontou",
  fechado_por: "Fechado por",
};
type Column = keyof typeof fields;
const extra: Record<Metric, Column[]> = {
  flow: ["movimento"],
  done: ["fechado_por"],
  open: [],
  back: ["idade", "controle", "desde"],
  sla: ["sla_solucao", "sla_h", "usado_h", "atraso_h", "venceu_com"],
  resp: ["sla_resposta", "prazo_resp_h", "resposta_h"],
  csat: ["nota", "avaliado"],
  ef: ["minutos", "apontou"],
  reopen: ["reaberto", "por"],
};
// Larguras estáveis evitam deslocamentos durante a troca de linhas virtualizadas.
const widths: Record<Column, number> = {
  ticket: 86,
  assunto: 258,
  cliente: 99,
  modulo: 127,
  servico: 142,
  categoria: 138,
  urgencia: 92,
  equipe: 104,
  responsavel: 163,
  status: 114,
  justificativa: 139,
  aberto_em: 106,
  resolvido_em: 124,
  fechado_em: 116,
  movimento: 119,
  idade: 113,
  controle: 141,
  desde: 100,
  sla_solucao: 115,
  sla_resposta: 115,
  sla_h: 82,
  usado_h: 123,
  atraso_h: 149,
  venceu_com: 119,
  prazo_resp_h: 155,
  resposta_h: 190,
  nota: 72,
  avaliado: 116,
  reaberto: 122,
  por: 134,
  minutos: 153,
  apontou: 166,
  fechado_por: 145,
};
const initialSort: Record<Metric, Column> = {
  open: "aberto_em",
  flow: "aberto_em",
  done: "resolvido_em",
  back: "idade",
  sla: "atraso_h",
  resp: "resposta_h",
  csat: "nota",
  ef: "minutos",
  reopen: "reaberto",
};
const heading = {
  flow: "Abertos e resolvidos",
  open: "Abertos",
  done: "Resolvidos",
  back: "Backlog",
  sla: "SLA de Solução",
  resp: "SLA de 1ª Resposta",
  ef: "Tickets com horas apontadas",
  csat: "Avaliações de CSAT",
  reopen: "Reaberturas",
};
function display(row: Row, k: Column) {
  const v = row[k];
  if (v == null || v === "") return "—";
  if (k === "sla_solucao" || k === "sla_resposta") return v === "no prazo" ? "No prazo" : "Fora do prazo";
  if (k.endsWith("_h") || k === "minutos") return nf(Number(v) / (k === "minutos" ? 60 : 1), 1) + " h";
  if (k.endsWith("_em") || ["desde", "reaberto", "avaliado"].includes(k)) return date(String(v));
  if (k === "fechado_por" || k === "por")
    return v === "aguardando" ? "Aguardando aceite" : String(v)[0].toUpperCase() + String(v).slice(1);
  return String(v);
}
const collator = new Intl.Collator("pt-BR", { numeric: true });
const height = 32;
export function Details({
  s,
  kind,
  selection,
  listOnly,
  toggleList,
  clear,
}: {
  s: Summary;
  kind: Metric;
  selection?: Selection;
  listOnly: boolean;
  toggleList: () => void;
  clear: () => void;
}) {
  const [sort, setSort] = useState<{ key: Column; dir: number }>({
    key: initialSort[kind],
    dir: kind === "csat" ? 1 : -1,
  });
  const columns = useMemo<Column[]>(
    () => [
      "ticket",
      "assunto",
      ...extra[kind],
      "cliente",
      "modulo",
      "servico",
      "categoria",
      "urgencia",
      "equipe",
      "responsavel",
      "status",
      "justificativa",
      "aberto_em",
      "resolvido_em",
      "fechado_em",
    ],
    [kind],
  );
  const [query, setQuery] = useState("");
  const term = normalizeLabel(query);
  const rows = useMemo(
    () =>
      (selection?.rows ?? records(s, kind))
        .filter((r) => !term || columns.some((k) => normalizeLabel(display(r, k)).includes(term)))
        .sort((a, b) => {
          const x = a[sort.key],
            y = b[sort.key];
          const empty = (v: unknown) => Number(v == null || v === "");
          if (empty(x) || empty(y)) return empty(x) - empty(y);
          return (
            sort.dir *
              (typeof x === "number" && typeof y === "number"
                ? x - y
                : collator.compare(String(x), String(y))) || Number(b.ticket) - Number(a.ticket)
          );
        }),
    [s, kind, selection, sort, term, columns],
  );
  const owners = useMemo(() => personLabels(rows.map((r) => r.responsavel)), [rows]);
  const panel = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [size, setSize] = useState(40);
  useLayoutEffect(() => {
    const el = panel.current!;
    el.scrollTop = 0;
    setTop(0);
  }, [rows]);
  useLayoutEffect(() => {
    const el = panel.current!;
    const ro = new ResizeObserver(() => setSize(Math.ceil(el.clientHeight / height) + 16));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const first = Math.max(0, Math.floor(top / height) - 8);
  const gap = (n: number) =>
    n > 0 ? (
      <tr aria-hidden="true">
        <td colSpan={columns.length} style={{ height: n * height, padding: 0, border: 0 }} />
      </tr>
    ) : null;
  const range = selection?.range ?? s.range;
  const period = kind === "back" ? "Posição em " + date(range.to) : label(range);
  const title = [...new Set([heading[kind], selection?.name, period].filter(Boolean))].join(" · ");
  const listAction = listOnly ? "Mostrar gráficos" : "Ampliar lista";
  const opened = kind === "flow" ? rows.filter((r) => r.movimento === "Aberto").length : 0;
  return (
    <section className="si-box si-detail">
      <header>
        <h3>{title}</h3>
        <small aria-live="polite" data-rows={rows.length}>
          {nf(rows.length)} registros
          {kind === "ef"
            ? " · " + nf(minutes(rows) / 60, 1) + " h apontadas"
            : kind === "flow"
              ? " · " + opened + " abertos e " + (rows.length - opened) + " resolvidos"
              : ""}
        </small>
        <div className="si-actions">
          <input
            type="search"
            value={query}
            aria-label="Pesquisar na lista"
            placeholder="Pesquisar na lista"
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            className="si-download"
            disabled={!rows.length}
            onClick={() =>
              exportTableToExcel(
                columns.map((k) => fields[k]),
                rows.map((row) => columns.map((k) => display(row, k))),
                title,
                term ? "Pesquisa · " + query : undefined,
              )
            }
          >
            <DownloadOutlined fontSize="small" /> Excel
          </button>
          <button
            className="si-toggle-list"
            onClick={toggleList}
            aria-label={listAction}
            data-hint={listAction}
          >
            {listOnly ? <UnfoldLessRounded fontSize="small" /> : <UnfoldMoreRounded fontSize="small" />}
          </button>
          {selection ? (
            <button className="si-clear" onClick={clear}>
              Ver todos
            </button>
          ) : null}
        </div>
      </header>
      <div
        className="si-scroll"
        ref={panel}
        onScroll={(e) => setTop(e.currentTarget.scrollTop)}
        tabIndex={0}
        role="region"
        aria-label="Lista de tickets"
      >
        <table
          aria-rowcount={rows.length + 1}
          style={{ minWidth: columns.reduce((sum, k) => sum + widths[k], 0) }}
        >
          <colgroup>
            {columns.map((k) => (
              <col key={k} style={{ width: widths[k] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((k) => (
                <th key={k} aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                  <button
                    data-hint={fields[k]}
                    onClick={() => setSort({ key: k, dir: sort.key === k ? -sort.dir : 1 })}
                  >
                    {fields[k]} {sort.key === k ? (sort.dir === 1 ? "↑" : "↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gap(first)}
            {rows.slice(first, first + size).map((r, i) => (
              <tr aria-rowindex={first + i + 2} key={first + i}>
                {columns.map((k) => {
                  const v = display(r, k);
                  return (
                    <td
                      key={k}
                      className={v === "Fora do prazo" ? "si-red" : ""}
                      data-hint={v}
                      aria-label={k === "responsavel" ? v : undefined}
                    >
                      {k === "ticket" ? (
                        <a
                          href={"https://siagri.movidesk.com/Ticket/Edit/" + v}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {v}
                        </a>
                      ) : k === "responsavel" ? (
                        (owners.get(v) ?? v)
                      ) : (
                        v
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            {gap(rows.length - first - size)}
          </tbody>
        </table>
        {!rows.length && <div className="si-empty">Nenhum ticket para esta seleção.</div>}
      </div>
    </section>
  );
}

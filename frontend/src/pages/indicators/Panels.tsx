import { slaTargets } from "../../utils/timestampSla";
import {
  ageColors,
  blue,
  colors,
  green,
  red,
  orange,
  gold,
  pink,
  purple,
  teal,
  nf,
  pct,
  metric,
  type Card,
} from "./presentation";
import { useMemo, type ReactNode } from "react";
import { Box } from "@mui/material";
import {
  OpenInFullRounded,
  MoveToInboxOutlined,
  CheckCircleOutlineRounded,
  AssignmentLateOutlined,
  BarChartRounded,
  BusinessOutlined,
  PieChartOutlineRounded,
  GroupsOutlined,
  TimerOutlined,
  ForumOutlined,
  SpeedOutlined,
  SentimentSatisfiedAltRounded,
  TrendingUpRounded,
  TrendingDownRounded,
  TrendingFlatRounded,
} from "@mui/icons-material";
import { HubCardHeader } from "../../components/HubCardHeader";
import { cardSurface } from "../../theme/layoutTokens";
import {
  ages,
  bands,
  ageIndex,
  answered,
  buckets,
  good,
  group,
  label,
  onTime,
  rate,
  records,
  steps,
  type Step,
  type Summary,
  type Range,
  type Row,
} from "./model";
import { Area, Breakdown, Columns, Keys, Pick, Pie, Segments, Values, type Part, type Point } from "./charts";

const titles = {
  open: "Abertos no período",
  done: "Resolvidos no período",
  back: "Backlog",
  flow: "Abertos × resolvidos",
  customers: "Abertos por cliente",
  categories: "Abertos por categoria",
  agents: "Resolução por agente",
  sla: "SLA de Solução",
  resp: "SLA de 1ª Resposta",
  ef: "Efetividade",
  csat: "CSAT",
};
const appearance = {
  open: [MoveToInboxOutlined, "cyan"],
  done: [CheckCircleOutlineRounded, "green"],
  back: [AssignmentLateOutlined, "warning"],
  flow: [BarChartRounded, "cyan"],
  customers: [BusinessOutlined, "warning"],
  categories: [PieChartOutlineRounded, "violet"],
  agents: [GroupsOutlined, "green"],
  sla: [TimerOutlined, "cyan"],
  resp: [ForumOutlined, "violet"],
  ef: [SpeedOutlined, "warning"],
  csat: [SentimentSatisfiedAltRounded, "green"],
} as const;

function Trend({ value }: { value: number }) {
  const Icon = value > 0 ? TrendingUpRounded : value < 0 ? TrendingDownRounded : TrendingFlatRounded;
  return <Icon aria-hidden fontSize="inherit" />;
}
function Goal({ card, s }: Pick<Props, "card" | "s">) {
  if (card !== "sla" && card !== "resp" && card !== "ef") return null;
  const n = s.ratios[card];
  if (n == null) return null;
  const met = n >= targets[card];
  return (
    <span className="si-badge" style={{ background: met ? green : red }}>
      {met ? "na meta" : "abaixo"}
    </span>
  );
}

const targets = { sla: slaTargets.solution, resp: slaTargets.response, ef: 75 };
const agingTarget: number | undefined = undefined;
const delta = (v: number, d = 1) => (v > 0 ? "+" : "") + nf(v, d);
const split = { sla: onTime, resp: answered, csat: good };
const approved = (s: Summary, k: keyof typeof split): Part[] => [
  { name: k === "csat" ? "Notas 4 e 5" : "Dentro do prazo", color: green, rows: s[k].filter(split[k]) },
  { name: k === "csat" ? "Notas 1 a 3" : "Fora do prazo", color: red, rows: s[k].filter((r) => !split[k](r)) },
];
const supportParts = (rows: Row[]): Part[] =>
  ["Suporte", "Cliente"].map((key, i) => ({
    name: i ? "Com o cliente" : "Com o Suporte",
    color: i ? orange : blue,
    rows: rows.filter((r) => r.controle === key),
  }));
const ageParts = (rows: Row[]) =>
  bands.map((name, i) => ({ name, color: ageColors[i], rows: rows.filter((r) => ageIndex(r, true) === i) }));
type Common = { s: Summary; previous: Summary | null; vs: string };
type Props = Common & {
  card: Card;
  zoom: boolean;
  expand: () => void;
  calculate: (r: Range) => Summary;
  step: Step;
  setStep: (v: Step) => void;
  order: string;
  setOrder: (s: string) => void;
};
function Kpi({ card, s, previous: p, vs, zoom }: Props) {
  if (card === "open" || card === "done") {
    const n = s[card].length,
      b = p?.[card].length;
    return (
      <>
        <Pick rows={s[card]} name={titles[card]} className="si-num">
          {nf(n)}
        </Pick>
        <small>pela data de {card === "open" ? "abertura" : "resolução"}</small>
        {!!b && p && (
          <Pick
            rows={p[card]}
            name={"Período anterior · " + label(p.range)}
            range={p.range}
            className="si-change"
          >
            <Trend value={n - b} />
            {delta(Math.round(100 * (n / b - 1)), 0)}% vs {vs}
          </Pick>
        )}
      </>
    );
  }
  if (card === "back")
    return (
      <>
        <div className="si-flex">
          <Pick name="Backlog" rows={s.back} className="si-num">
            {nf(s.back.length)}
          </Pick>
          <div>
            {supportParts(s.back).map((p) => (
              <Pick key={p.name} {...p}>
                <i className="si-dot" style={{ background: p.color }} />
                <b>{p.rows.length}</b> {p.name.toLowerCase().replace("suporte", "Suporte")}
              </Pick>
            ))}
          </div>
        </div>
        <small>
          {s.range.to === s.range.from
            ? "Posição em " + label(s.range)
            : "Tickets em " + label({ from: s.range.to, to: s.range.to })}
        </small>
        <div className="si-inline">
          {p && (
            <Pick
              className="si-change"
              name={"Backlog anterior · " + label(p.range)}
              range={p.range}
              rows={p.back}
            >
              {p.back.length} em {vs}
            </Pick>
          )}
          {!zoom && (
            <Pick name="Suporte há mais de 30 dias" rows={s.old} className="si-red">
              {s.old.length} do Suporte há mais de 30 dias
            </Pick>
          )}
        </div>
        {zoom && (
          <div className="si-old">
            <small>Do que está com o Suporte</small>
            <Pick name="Suporte há mais de 30 dias" rows={s.old}>
              <b className="si-red">
                {s.old.length} ({pct(s.ratios.aging)})
              </b>
              <small>há mais de 30 dias</small>
            </Pick>
            <Pick name="Idade mediana · Suporte" rows={s.support}>
              <b>{nf(s.median, s.median != null && s.median % 1 ? 1 : 0)} dias</b>
              <small>idade mediana</small>
            </Pick>
            <Pick
              name="Mais antigo · Suporte"
              rows={s.support.filter((r) => r.idade === s.support.at(-1)?.idade)}
            >
              <b>{nf(s.support.at(-1)?.idade)} dias</b>
              <small>o mais antigo</small>
            </Pick>
          </div>
        )}
      </>
    );
  if (card === "sla" || card === "resp" || card === "ef" || card === "csat") {
    const k = card,
      n = s.ratios[k],
      b = p?.ratios[k],
      rows = s[k],
      target = k === "csat" ? null : targets[k];
    const indicator = (
      <Pick name={titles[k]} className="si-num" rows={rows}>
        {pct(n)}
      </Pick>
    );
    const variation =
      p && n != null && b != null ? (
        <Pick name={"Período anterior · " + label(p.range)} range={p.range} rows={p[k]} className="si-change">
          <Trend value={n - b} />
          {delta(n - b)} p.p. vs {vs}
        </Pick>
      ) : null;
    if (k === "csat")
      return (
        <>
          <div className="si-flex">
            <div>
              {indicator}
              {variation}
            </div>
            <div className="si-csat-stats">
              <Pick name="Resolvidos" rows={s.done} kind="done">
                <b>{s.done.length}</b> resolvidos
              </Pick>
              <Pick name="Respostas" rows={rows}>
                <b>{rows.length}</b> respostas
              </Pick>
              <Pick name="Nota média" rows={rows}>
                <b>{nf(rows.length ? rows.reduce((a, r) => a + r.nota!, 0) / rows.length : null, 2)}</b> nota
                média
              </Pick>
            </div>
          </div>
          <div className="si-faces">
            {["Péssimo", "Ruim", "Neutro", "Bom", "Ótimo"].map((name, i) => {
              const subset = rows.filter((r) => r.nota === i + 1);
              return (
                <Pick key={name} name={name} rows={subset}>
                  <span>{["😞", "🙁", "😐", "🙂", "😃"][i]}</span>
                  <small>{name}</small>
                  <small>
                    <b>{subset.length}</b> ({pct(rate(subset.length, rows.length))})
                  </small>
                </Pick>
              );
            })}
          </div>
        </>
      );
    if (k === "ef")
      return (
        <>
          {indicator}
          <small>meta {target}%</small>
          <Pick name="Horas apontadas" rows={rows} className="si-change si-hours">
            {nf(s.hours)} h de {nf(s.available)} h
          </Pick>
        </>
      );
    const parts = approved(s, k);
    return (
      <>
        <div className="si-quality">
          {!zoom && <Pie parts={parts} size={184} />}
          <div>
            {indicator}
            <small>
              meta {target}%. {k === "sla" ? "Resolvidos" : "Abertos"} no período
            </small>
            {variation}
            <Values parts={parts} total={rows.length} />
            <Pick className="si-total" name="Total no cálculo" rows={rows}>
              Total no cálculo <b>{nf(rows.length)}</b>
            </Pick>
          </div>
        </div>
      </>
    );
  }
}
function agentGroups({ s }: { s: Summary }) {
  const people = group([...s.done, ...s.reopen], "responsavel");
  return people.map(([name, all]) => {
    const rows = all.filter((t) => !t.reaberto);
    return {
      name,
      parts: [
        { name: "Resolvidos", rows, color: teal },
        { name: "Aceitos pelo cliente", rows: rows.filter((r) => r.fechado_por === "cliente"), color: purple },
        { name: "Fechados pelo sistema", rows: rows.filter((r) => r.fechado_por === "sistema"), color: gold },
        {
          name: "Reabertos pelo cliente",
          rows: all.filter((r) => r.por === "cliente"),
          color: red,
          kind: "reopen" as const,
        },
        {
          name: "Reabertos pelo agente",
          rows: all.filter((r) => r.por === "agente"),
          color: pink,
          kind: "reopen" as const,
        },
      ],
    };
  });
}
function AgentChart({ s, order }: Props) {
  const data = agentGroups({ s });
  const unidentified = s.reopen.filter((r) => r.por !== "cliente" && r.por !== "agente");
  const keys = [
    "Ordem alfabética",
    "Resolvidos",
    "Aceitos pelo cliente",
    "Fechados pelo sistema",
    "Reabertos pelo cliente",
    "Reabertos pelo agente",
  ];
  const index = keys.indexOf(order) - 1;
  data.sort(
    (a, b) =>
      (index >= 0 ? b.parts[index].rows.length - a.parts[index].rows.length : 0) ||
      a.name.localeCompare(b.name, "pt-BR"),
  );
  const parts =
    data[0]?.parts.map((part, i) => ({ ...part, rows: data.flatMap((g) => g.parts[i].rows) })) ?? [];
  return (
    <>
      <small>
        Tickets resolvidos no período, pelo responsável atual do ticket, e como cada um foi encerrado
      </small>
      <Keys parts={parts} />
      <Columns groups={data} />
      <div className="si-inline si-note hub-card-footer">
        Total
        <Pick name="Resolvidos" rows={s.done}>
          {s.done.length} resolvidos
        </Pick>
        {unidentified.length > 0 && (
          <Pick kind="reopen" name="Reaberturas sem perfil" rows={unidentified}>
            {unidentified.length} reaberturas sem perfil
          </Pick>
        )}
        {Object.entries({
          cliente: "aceitos pelo cliente",
          sistema: "fechados pelo sistema",
          equipe: "fechados pela equipe",
          aguardando: "aguardando aceite",
          desconhecido: "sem identificação",
        }).map(([key, name]) => {
          const rows = s.done.filter((r) => r.fechado_por === key);
          return (
            rows.length > 0 && (
              <Pick key={key} name={name} rows={rows}>
                {rows.length} ({pct(rate(rows.length, s.done.length))}) {name}
              </Pick>
            )
          );
        })}
      </div>
    </>
  );
}
const movement = (p: Summary): Part[] => [
  { name: "Abertos", color: blue, kind: "open", rows: p.open },
  { name: "Resolvidos", color: teal, kind: "done", rows: p.done },
];
function Volume({ points, card }: { points: Point[]; card: Card }) {
  const groups = points.map((p) => ({
    name: p.name,
    range: p.range,
    parts: movement(p).filter((v) => card === "flow" || v.kind === card),
    hint:
      label(p.range) +
      "\nAbertos · " +
      p.open.length +
      "\nResolvidos · " +
      p.done.length +
      "\nSaldo · " +
      (p.done.length - p.open.length),
  }));
  return <Columns groups={groups} />;
}
function Age({ s }: { s: Summary }) {
  return (
    <div className="si-aging">
      <div className="si-flex">
        <strong>Aging, em dias desde a abertura</strong>
        <Keys parts={supportParts(s.back)} />
      </div>
      {ages.map((name, i) => {
        const rows = s.back.filter((t) => ageIndex(t) === i);
        return (
          <div className="si-band" key={name}>
            <Pick className={i > 2 ? "si-red" : ""} name={name} rows={rows}>
              {name}
            </Pick>
            <Segments
              parts={supportParts(rows)}
              base={name}
              total={Math.max(1, ...ages.map((_, j) => s.back.filter((t) => ageIndex(t) === j).length))}
            />
            <Pick name={name} rows={rows}>
              <b>{rows.length}</b> <small>{pct(rate(rows.length, s.back.length))}</small>
            </Pick>
          </div>
        );
      })}
    </div>
  );
}
export function Panel(props: Props) {
  const { card, zoom, s, expand, step, setStep, order, setOrder, calculate } = props;
  const deep = zoom && ["open", "done", "sla", "resp", "ef", "csat", "back"].includes(card);
  const points = useMemo(
    () =>
      deep || card === "flow" ? buckets(s.range, step).map((r) => ({ ...calculate(r), name: r.name })) : [],
    [s.range, step, calculate, deep, card],
  );
  const timeline = (
    <select aria-label="Passo do gráfico" value={step} onChange={(e) => setStep(e.target.value as Step)}>
      {Object.entries(steps).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
  const agentOrder = (
    <select aria-label="Ordenar agentes" value={order} onChange={(e) => setOrder(e.target.value)}>
      {[
        "Ordem alfabética",
        "Resolvidos",
        "Aceitos pelo cliente",
        "Fechados pelo sistema",
        "Reabertos pelo cliente",
        "Reabertos pelo agente",
      ].map((k) => (
        <option key={k}>{k}</option>
      ))}
    </select>
  );
  let content: ReactNode;
  if (card === "agents") content = <AgentChart {...props} />;
  else if (card === "categories") {
    const parts = group(s.open, "categoria").map(([name, rows], i) => ({
      name,
      rows,
      color: colors[i % colors.length],
    }));
    content = (
      <div className="si-category">
        <Pie parts={parts} size={zoom ? 310 : 205} />
        <Values parts={parts} total={s.open.length} />
      </div>
    );
  } else if (card === "customers") content = <Breakdown field="cliente" rows={s.open} kind="open" />;
  else if (card === "flow")
    content = (
      <>
        <small>{points.length ? label({ from: points[0].range.from, to: s.range.to }) : ""}</small>
        <Keys parts={movement(s)} />
        <Volume points={points} card={card} />
      </>
    );
  else content = <Kpi {...props} />;
  const controls = card === "agents" ? agentOrder : card === "flow" ? timeline : null;
  const [Icon, tone] = appearance[card];
  const main = (
    <Box
      component="section"
      className={"si-box si-" + card}
      sx={{ ...cardSurface, "--card-accent": "var(--hub-" + tone + ")" }}
    >
      {zoom ? (
        <header>
          <h3>{titles[card]}</h3>
          {controls}
          <Goal card={card} s={s} />
        </header>
      ) : (
        <HubCardHeader
          compact
          icon={<Icon fontSize="small" />}
          title={titles[card]}
          tools={
            <>
              <Goal card={card} s={s} />
              {controls}
              <button
                className="si-expand"
                data-hint={"Expandir " + titles[card]}
                aria-label={"Expandir " + titles[card]}
                onClick={expand}
              >
                <OpenInFullRounded fontSize="inherit" />
              </button>
            </>
          }
        />
      )}
      {content}
    </Box>
  );
  if (!deep) return main;
  const fields =
    card === "back"
      ? (["cliente", "responsavel"] as const)
      : (["cliente", "categoria", "responsavel"] as const);
  const check = card === "sla" || card === "resp" || card === "csat" ? split[card] : undefined;
  const bars = (
    <div className="si-breaks">
      {fields.map((field) => (
        <Breakdown
          compact
          key={field}
          rows={records(s, metric(card))}
          field={field}
          kind={metric(card)}
          split={check}
        />
      ))}
    </div>
  );
  const trend =
    card === "open" || card === "done" ? (
      <Volume points={points} card={card} />
    ) : card === "sla" || card === "resp" || card === "ef" || card === "csat" ? (
      <Area points={points} field={card} target={card === "csat" ? undefined : targets[card]} />
    ) : null;
  return (
    <>
      <div className="si-deep">
        {main}
        <section className="si-box si-explain">
          {card === "back" ? (
            <Age s={s} />
          ) : (
            <div className="si-evolve">
              <header>
                <h3>Evolução</h3>
                {timeline}
              </header>
              {trend}
            </div>
          )}
          <div className="si-cuts">
            {(card === "sla" || card === "resp" || card === "csat") && <Keys parts={approved(s, card)} />}
            {bars}
            {card === "ef" && (
              <small>
                Horas por autor, inclusive em tickets internos e de outros clientes. Só período e responsável
                alteram a efetividade.
              </small>
            )}
          </div>
        </section>
      </div>
      {card === "back" && (
        <section className="si-box si-history">
          <div>
            <header>
              <h3>Evolução do backlog por idade</h3>
              {timeline}
            </header>
            <Keys parts={ageParts(s.back)} />
            <Columns
              stack
              groups={points.map((p) => ({ name: p.name, range: p.range, parts: ageParts(p.back) }))}
            />
          </div>
          <div>
            <h3>Com o Suporte há mais de 30 dias, em % do total do Suporte</h3>
            <Area field="aging" points={points} target={agingTarget} />
          </div>
        </section>
      )}
    </>
  );
}

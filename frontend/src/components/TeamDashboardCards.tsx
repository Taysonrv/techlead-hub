import { useId, useMemo, useState, type ReactNode } from "react";
import { Box, Card, CardContent, MenuItem, TextField, Typography } from "@mui/material";
import {
  ArrowOutwardRounded, CheckCircleRounded, InsightsOutlined, PendingActionsOutlined,
  RadioButtonUncheckedRounded, TrendingDownRounded, TrendingUpRounded, EmojiEventsOutlined,
} from "@mui/icons-material";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, usePlotArea } from "recharts";
import { brasiliaDateKey, coordinationPeriodOptions, formatCoordinationRange } from "../utils/coordinationPeriod";
import { isOperationallyOpen } from "../utils/operationalMetrics";
import {
  agentCounts, backlogSummary, cardPeriod, groupAgents, inBacklog, ownerName,
  type AgentMetric, type CardPreset, type DashboardTicket, type Period,
} from "../utils/teamDashboard";
import { analyticalPanelSx } from "../theme/layoutTokens";
import { FavoriteAction } from "./FavoriteAction";
import { InfoPopover, type InfoPopoverContent } from "./InfoPopover";
import styles from "./TeamDashboardCards.module.css";

export type { DashboardTicket } from "../utils/teamDashboard";

type Props = {
  tickets: DashboardTicket[];
  period: Period;
  onOpenTickets: (title: string, ticketIds: number[], subtitle: string) => void;
  isDark: boolean;
};

const backlogInfo = {
  title: "Tickets pendentes · Backlog",
  summary: "Total de tickets públicos em aberto ao final de cada dia.",
  calculation: "Hoje, contamos os status operacionais abertos. Para datas passadas, estimamos o saldo pelas datas de abertura, última reabertura e conclusão.",
  source: "Movidesk, tickets públicos da carteira selecionada.",
  periodRule: "A variação compara o último dia com a véspera. A média e o pico consideram apenas o intervalo exibido.",
  notes: "O Movidesk não fornece saldos históricos diários. Reaberturas podem alterar as estimativas.",
};

const agentInfo = {
  title: "Resolução por agente",
  summary: "Os resultados são atribuídos ao responsável atual de cada ticket.",
  calculation: "Resolvidos considera a data da resolução. Fechados é o subconjunto desses tickets com status fechado, sem cancelamentos. Avaliações conta as respostas válidas, mesmo sem comentário.",
  source: "Tickets e pesquisas de satisfação do Movidesk.",
  periodRule: "As avaliações usam a data da resposta. Um ticket pode receber mais de uma avaliação.",
  notes: "As barras usam a mesma escala. Selecione os totais para ocultar ou exibir séries e os valores por agente para consultar tickets.",
};

const fullDate = (key: string) => key.split("-").reverse().join("/");
const shortDate = (key: string) => key.slice(5).split("-").reverse().join("/");
const dateRange = (period: Period) => ({ startDate: brasiliaDateKey(period.start), endDate: brasiliaDateKey(period.end) });
const format = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function useCardPeriod(global: Period, today: string) {
  const [preset, setPreset] = useState<CardPreset>("global");
  const [dates, setDates] = useState(() => dateRange(global));
  const period = useMemo(() => cardPeriod(preset, global, dates, today), [preset, global, dates, today]);

  function changePreset(next: CardPreset) {
    if (next === "day" || next === "custom") setDates(dateRange(period ?? global));
    setPreset(next);
  }

  return { preset, dates, changePreset, setDates, period, today };
}

function CardHeader({ info, icon, id, filter, children }: {
  info: InfoPopoverContent;
  icon: ReactNode;
  id: string;
  filter: ReturnType<typeof useCardPeriod>;
  children?: ReactNode;
}) {
  const { preset, changePreset, dates, setDates, period, today } = filter;
  const custom = preset === "custom";
  const day = preset === "day";
  const inputProps = { inputLabel: { shrink: true }, htmlInput: { lang: "pt-BR", max: today } };
  return <>
    <div className={styles.header}>
      <div className={styles.heading}>
        <span className={styles.icon}>{icon}</span>
        <div>
          <Typography variant="h6" component="h2" sx={{ lineHeight: 1.25 }}>{info.title}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: .35 }}>
            {period ? formatCoordinationRange(dateRange(period)) : "Revise o período"}
          </Typography>
        </div>
        <div className={styles.actions}>
          <InfoPopover info={info} />
          <FavoriteAction title={info.title} targetId={id} />
        </div>
      </div>
      <div className={styles.filters} data-preset={preset} data-agent={Boolean(children)}>
        {children}
        <TextField size="small" select label="Período" value={preset}
          onChange={event => changePreset(event.target.value as CardPreset)}>
          <MenuItem value="global">Período geral</MenuItem>
          <MenuItem value="day">Dia</MenuItem>
          {coordinationPeriodOptions.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
        </TextField>
        {custom && <TextField size="small" label="Data inicial" type="date" value={dates.startDate}
          error={!period} slotProps={inputProps}
          onChange={event => setDates({ ...dates, startDate: event.target.value })} />}
        {(day || custom) && <TextField size="small" label={day ? "Data" : "Data final"} type="date"
          value={dates.endDate} error={!period} slotProps={inputProps}
          onChange={event => setDates({ ...dates, endDate: event.target.value })} />}
      </div>
    </div>
    {!period && <Typography role="alert" color="error" variant="body2">
      {day ? "Escolha uma data até hoje." : "Escolha datas até hoje, com início anterior ou igual à data final."}
    </Typography>}
  </>;
}

type Backlog = NonNullable<ReturnType<typeof backlogSummary>>;
type Point = Backlog["last"];

// Hover events are throttled. Resolve clicks directly on the evenly spaced day axis.
function DaySelection({ series, open }: { series: Point[]; open: (point: Point) => void }) {
  const plot = usePlotArea();
  if (!plot?.width) return null;
  return <rect x={plot.x - 6} y={plot.y} width={plot.width + 12} height={plot.height}
    fill="transparent" cursor="pointer" aria-hidden="true" onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      const x = (event.clientX - rect.left) * (plot.width + 12) / rect.width - 6;
      const ratio = Math.max(0, Math.min(1, x / plot.width));
      open(series[Math.round(ratio * (series.length - 1))]);
    }} />;
}

function BacklogChart({ summary, open }: { summary: Backlog; open: (point: Point) => void }) {
  const gradient = useId();
  const { series, mean, today } = summary;
  const min = series.reduce((value, point) => Math.min(value, point.total), Infinity);
  const margin = Math.max(2, Math.ceil((summary.peak.total - min) * .24));
  const multiYear = series[0].key.slice(0, 4) !== summary.last.key.slice(0, 4);
  return <div className={styles.plot}>
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={series} margin={{ top: 12, right: 22, bottom: 0, left: 0 }}
        title="Backlog por dia">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--series)" stopOpacity={.32} />
            <stop offset="100%" stopColor="var(--series)" stopOpacity={.015} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--hub-text-muted)" strokeDasharray="3 6" />
        <XAxis dataKey="key" tickFormatter={key => multiYear ? fullDate(key) : shortDate(key)}
          interval="preserveStartEnd" minTickGap={30} tickMargin={10} height={34} tickLine={false}
          axisLine={false} tick={{ fill: "var(--hub-text-secondary)", fontSize: 12 }} />
        <YAxis width="auto" domain={[Math.max(0, min - margin), summary.peak.total + margin]}
          tickCount={5} allowDecimals={false} tickMargin={10} axisLine={false} tickLine={false}
          tick={{ fill: "var(--hub-text-secondary)", fontSize: 12 }} />
        <ReferenceLine y={mean} stroke="var(--hub-text-muted)" strokeDasharray="6 5" />
        <Tooltip cursor={{ stroke: "var(--series)", strokeDasharray: "4 4" }} isAnimationActive={false}
          content={({ active, payload }) => {
            const point: Point | undefined = payload?.[0]?.payload;
            if (!active || !point) return null;
            return <div className={styles.tooltip}>
              {fullDate(point.key)} · {point.date < today ? "Estimativa" : "Atual"}
              <strong>{format(point.total)} {point.total === 1 ? "ticket" : "tickets"}</strong>
            </div>;
          }} />
        <Area dataKey="total" type="monotone" stroke="var(--series)" strokeWidth={2.5}
          fill={`url(#${gradient})`} fillOpacity={1} isAnimationActive={false}
          dot={series.length <= 31 && { r: 3, fill: "var(--hub-surface)", strokeWidth: 2 }}
          activeDot={{ r: 5, fill: "var(--series)", stroke: "var(--hub-surface)", strokeWidth: 2 }} />
        <DaySelection series={series} open={open} />
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}

function BacklogCard({ tickets, period, onOpenTickets, today }: Props & { today: string }) {
  const filter = useCardPeriod(period, today);
  const summary = useMemo(() => filter.period && backlogSummary(tickets, filter.period, today),
    [tickets, filter.period, today]);
  const hasPublic = tickets.some(ticket => ticket.ticketType === 2);
  const unclassified = tickets.filter(ticket => ticket.ticketType == null && isOperationallyOpen(ticket)).length;
  const id = "section-backlog-pendentes";

  function open(point: Point) {
    if (!summary) return;
    const historical = point.date < summary.today;
    const ids = tickets.filter(ticket => inBacklog(ticket, point.date, summary.today)).map(ticket => ticket.movideskId);
    onOpenTickets(historical ? `Backlog estimado em ${fullDate(point.key)}` : "Backlog atual", ids,
      historical ? "Estimativa pelas datas de abertura, reabertura e conclusão." : "Tickets públicos atualmente pendentes na base importada.");
  }

  return <Card id={id} sx={analyticalPanelSx}>
    <CardContent className={styles.content}>
      <CardHeader id={id} info={backlogInfo} icon={<PendingActionsOutlined />} filter={filter} />
      {filter.period && !summary && <Typography role="alert" color="error" variant="body2">
        Para consultar o backlog diário, selecione até 3.660 dias.
      </Typography>}
      {!hasPublic && <Typography role="status" variant="body2" color="warning.main">
        Nenhum ticket público classificado foi recebido. Verifique a carga antes de interpretar o saldo.
      </Typography>}
      {unclassified > 0 && <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Pendências sem classificação de tipo, fora do backlog público · {unclassified}
      </Typography>}
      {hasPublic && summary && <>
        <div className={styles.stats} data-single={summary.series.length === 1}>
          <button type="button" onClick={() => open(summary.last)}>
            <span>{summary.last.key === today ? "Backlog atual" : "Backlog estimado"} <ArrowOutwardRounded /></span>
            <strong className={styles.accent}>{format(summary.last.total)} <small>em {shortDate(summary.last.key)}</small></strong>
          </button>
          <div>
            <span>Variação diária</span>
            <strong style={{ color: summary.delta > 0 ? "var(--hub-warning)" : summary.delta < 0 ? "var(--hub-success)" : undefined }}>
              {summary.delta > 0 ? <TrendingUpRounded /> : summary.delta < 0 ? <TrendingDownRounded /> : null}
              {summary.delta > 0 ? "+" : ""}{format(summary.delta)} <small>vs. {shortDate(summary.previous.key)}</small>
            </strong>
          </div>
          {summary.series.length === 1 ?
            <button type="button" onClick={() => open(summary.previous)}>
              <span>Dia anterior <ArrowOutwardRounded /></span>
              <strong>{format(summary.previous.total)} <small>em {shortDate(summary.previous.key)}</small></strong>
            </button> : <>
              <div>
                <span>Média diária <i className={styles.dash} /></span>
                <strong>{format(summary.mean)}</strong>
              </div>
              <button type="button" onClick={() => open(summary.peak)}>
                <span>Pico do período <ArrowOutwardRounded /></span>
                <strong>{format(summary.peak.total)} <small>em {shortDate(summary.peak.key)}</small></strong>
              </button>
            </>}
        </div>
        {summary.series.length > 1 && <BacklogChart summary={summary} open={open} />}
        <div className={styles.caption}>
          <span>Hoje usamos os status em aberto. Os dias anteriores são estimativas.</span>
          {summary.series.length > 1 && <span>Selecione um dia no gráfico para ver os tickets.</span>}
        </div>
      </>}
    </CardContent>
  </Card>;
}

const metrics = [
  { key: "resolved", label: "Resolvidos" },
  { key: "closed", label: "Fechados" },
  { key: "evaluated", label: "Avaliações" },
] as const;

function AgentCard({ tickets, period, onOpenTickets, today }: Props & { today: string }) {
  const filter = useCardPeriod(period, today);
  const [selected, setSelected] = useState("");
  const [hidden, setHidden] = useState<AgentMetric[]>([]);
  const visible = metrics.filter(({ key }) => !hidden.includes(key));
  const agents = useMemo(() => filter.period ? groupAgents(tickets, filter.period) : [], [tickets, filter.period]);
  const owners = useMemo(() => [...new Set(tickets.map(ownerName))].sort((a, b) => a.localeCompare(b, "pt-BR")), [tickets]);
  const current = owners.includes(selected) ? selected : "";
  const rows = current ? agents.filter(agent => agent.owner === current) : agents;
  const max = rows.reduce((best, row) => Math.max(best, ...visible.map(({ key }) => row[key])), 1);
  const top = rows[0]?.resolved;
  const leaders = rows.filter(row => row.resolved === top);
  const id = "section-agent-performance";

  function open(owner: string, key: AgentMetric, label: string) {
    const bounds = filter.period;
    if (!bounds) return;
    const ids = tickets.filter(ticket => ownerName(ticket) === owner && agentCounts(ticket, bounds)[key] > 0)
      .map(ticket => ticket.movideskId);
    onOpenTickets(`${label} · ${owner}`, ids, key === "evaluated"
      ? "Cada ticket aparece uma vez, mesmo que tenha recebido várias avaliações."
      : "A atribuição considera o responsável atual do ticket.");
  }

  return <Card id={id} sx={analyticalPanelSx}>
    <CardContent className={styles.content} data-agent="true">
      <CardHeader id={id} info={agentInfo} icon={<InsightsOutlined />} filter={filter}>
        <TextField size="small" select label="Agente" value={current}
          onChange={event => setSelected(event.target.value)} title={current || "Todos os agentes"}
          slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}>
          <MenuItem value="">Todos os agentes</MenuItem>
          {owners.map(owner => <MenuItem key={owner} value={owner}>{owner}</MenuItem>)}
        </TextField>
      </CardHeader>
      {filter.period && <>
        <div className={styles.metrics} role="group" aria-label="Séries exibidas no gráfico">
          {metrics.map(({ key, label }) => {
            const active = !hidden.includes(key);
            const total = rows.reduce((sum, row) => sum + row[key], 0);
            return <button key={key} type="button" data-metric={key} aria-pressed={active}
              title={`${active ? "Ocultar" : "Exibir"} ${label.toLowerCase()}`}
              onClick={() => setHidden(previous => previous.includes(key) ? previous.filter(item => item !== key) : [...previous, key])}>
              {active ? <CheckCircleRounded /> : <RadioButtonUncheckedRounded />}
              <span>{label}</span>
              <strong>{format(total)}</strong>
            </button>;
          })}
        </div>
        {rows.length && visible.length ? <>
          <div className={styles.ranking} style={{ "--count": visible.length } as React.CSSProperties}>
            <div className={styles.columnLabels}>
              <span>Agente</span>
              {visible.map(({ key, label }) => <span key={key}>{label}</span>)}
            </div>
            {rows.map(row => <div className={styles.row} key={row.owner}>
              <div className={styles.name}>
                <span aria-hidden="true">{row.owner.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
                {row.owner}
              </div>
              {visible.map(({ key, label }) => <button key={key} type="button" data-metric={key}
                disabled={!row[key]} onClick={() => open(row.owner, key, label)}
                aria-label={`${label} · ${row.owner} · ${row[key]}`}>
                <span className={styles.mobileLabel}>{label}</span>
                <span className={styles.track}><span style={{ width: `${100 * row[key] / max}%` }} /></span>
                <strong>{format(row[key])}</strong>
              </button>)}
            </div>)}
          </div>
          <div className={styles.caption}>
            {!current && !hidden.includes("resolved") && top > 0 && <span className={styles.leader}>
              <EmojiEventsOutlined fontSize="small" />
              {leaders.length === 1 ? leaders[0].owner : `${leaders.length} agentes empatados`} · {format(top)} {top === 1 ? "resolução" : "resoluções"}
            </span>}
            <span>Selecione um valor por agente para ver os tickets.</span>
          </div>
        </> : <Typography role="status" variant="body2" color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
          {visible.length ? "Sem resoluções, fechamentos ou avaliações para este filtro." : "Selecione um dos totais para voltar a exibir a série."}
        </Typography>}
      </>}
    </CardContent>
  </Card>;
}

export function TeamDashboardCards(props: Props) {
  const today = brasiliaDateKey(new Date());
  return <Box component="section" aria-label="Indicadores de backlog e resolução por agente"
    className={styles.cards} data-dark={props.isDark}>
    <BacklogCard {...props} today={today} />
    <AgentCard {...props} today={today} />
  </Box>;
}

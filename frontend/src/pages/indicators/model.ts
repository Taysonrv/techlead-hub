export type Ticket = {
  ticket: string;
  assunto: string;
  cliente: string;
  equipe: string;
  responsavel: string;
  categoria: string;
  urgencia: string;
  modulo: string;
  servico: string;
  status: string;
  justificativa: string;
  aberto_em: string;
  resolvido_em: string;
  fechado_em: string;
  conta_indicador: boolean;
  sla_solucao: string;
  sla_resposta: string;
  fechado_por: string;
  reaberturas: string;
  sla_h?: number;
  usado_h?: number;
  atraso_h?: number;
  venceu_com?: string;
  prazo_resp_h?: number;
  resposta_h?: number;
};
export type Feed = {
  position: string;
  warnings: string[];
  tickets: Ticket[];
  permanencia: { ticket: string; de: string; ate: string; controle: string }[];
  csat: { ticket: string; nota: number; avaliado_em: string }[];
  apont_ticket: { ticket: string; data: string; pessoa: string; minutos: number; util: boolean }[];
  holidays: string[];
};
export type Row = Ticket & {
  movimento?: string;
  idade?: number;
  desde?: string;
  controle?: string;
  nota?: number;
  avaliado?: string;
  reaberto?: string;
  por?: string;
  minutos?: number;
  apontou?: string;
  partes?: Map<string, number>;
};
export type Range = { from: string; to: string };
export const periods = {
  dia: "Dia",
  mes: "Este mês",
  passado: "Mês passado",
  d7: "Últimos 7 dias",
  d30: "Últimos 30 dias",
  d60: "Últimos 60 dias",
  d90: "Últimos 90 dias",
  semestre: "Este semestre",
  ano: "Este ano",
  custom: "Personalizado",
};
export const meetingPeriods = { week: "Esta semana", lastWeek: "Semana passada", today: "Hoje" };
export type Period = keyof typeof periods | keyof typeof meetingPeriods;
export type Filters = {
  period: Period;
  dia: string;
  de: string;
  ate: string;
  cliente: string[];
  equipe: string[];
  responsavel: string[];
};
export const initial: Filters = {
  period: "mes",
  dia: "",
  de: "",
  ate: "",
  cliente: [],
  equipe: [],
  responsavel: [],
};
export const steps = { auto: "Conforme o período", day: "Dia", week: "Semana", month: "Mês", year: "Ano" };
export type Step = keyof typeof steps;
const lower = "2025-01-01";
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const add = (s: string, n: number) => iso(Date.parse(s) + n * 86400000);
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
const month = (s: string, n = 0) => iso(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1 + n, 1));
const weekday = (s: string) => new Date(s).getUTCDay();
export const date = (s: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const months = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
export const label = (r: Range) => (r.from === r.to ? date(r.to) : date(r.from) + " a " + date(r.to));
export function interval(today: string, f: Filters, holidays: string[] = []) {
  const before = (s: string) => {
    let d = add(s, -1);
    while ([0, 6].includes(weekday(d)) || holidays.includes(d)) d = add(d, -1);
    return d;
  };
  const limit = (s: string, fallback: string) =>
    !s || !Number.isFinite(Date.parse(s)) ? fallback : s > today ? today : s < lower ? lower : s;
  let from = month(today),
    to = today,
    n = 1;
  switch (f.period) {
    case "week":
    case "lastWeek": {
      const monday = add(today, -((weekday(today) + 6) % 7));
      const from = f.period === "week" ? monday : add(monday, -7);
      const to = f.period === "week" ? today : add(monday, -1);
      const previous = add(from, -7) < lower ? null : { from: add(from, -7), to: add(to, -7) };
      return { current: { from, to }, previous, vs: "semana anterior" };
    }
    case "today":
      from = today;
      n = 0;
      break;
    case "dia":
      from = to = limit(f.dia, before(today));
      break;
    case "mes":
      break;
    case "passado":
      to = add(from, -1);
      from = month(from, -1);
      break;
    case "ano":
      from = today.slice(0, 4) + "-01-01";
      n = 12;
      break;
    case "semestre":
      from = today.slice(0, 4) + (today.slice(5, 7) > "06" ? "-07-01" : "-01-01");
      n = 6;
      break;
    case "custom":
      from = limit(f.de, from);
      to = limit(f.ate, today);
      if (from > to) [from, to] = [to, from];
      n = 0;
      break;
    default:
      from = add(to, 1 - Number(f.period.slice(1)));
      n = 0;
  }
  const end = f.period === "dia" ? before(from) : add(from, -1);
  const start = f.period === "dia" ? end : n ? month(from, -n) : add(end, -days(from, to));
  const previous = start < lower ? null : { from: start, to: end };
  const vs =
    n === 1 && f.period !== "dia"
      ? months[+start.slice(5, 7) - 1]
      : n === 12
        ? start.slice(0, 4)
        : n === 6
          ? "semestre anterior"
          : from === to
            ? date(end).slice(0, 5)
            : days(from, to) + 1 + " dias anteriores";
  return { current: { from, to }, previous, vs };
}
export function buckets(range: Range, step: Step) {
  const size = days(range.from, range.to) + 1;
  const unit = step === "auto" ? (size <= 14 ? "day" : size <= 92 ? "week" : "month") : step;
  function start(s: string, n: number) {
    return unit === "day"
      ? add(s, -n)
      : unit === "week"
        ? add(s, -((weekday(s) + 6) % 7) - n * 7)
        : unit === "month"
          ? month(s, -n)
          : +s.slice(0, 4) - n + "-01-01";
  }
  let from = range.from;
  if (step !== "auto") {
    const min = start(range.to, { day: 6, week: 7, month: 11, year: 1 }[unit]);
    from = start(from, 0);
    if (from > min) from = min;
    if (unit === "day" && days(from, range.to) > 59) from = add(range.to, -59);
  } else if (size === 1) from = add(from, -6);
  if (from < lower) from = lower;
  const out = [];
  while (from <= range.to) {
    let to =
      unit === "day"
        ? from
        : unit === "week"
          ? add(from, (7 - weekday(from)) % 7)
          : unit === "month"
            ? add(month(from, 1), -1)
            : from.slice(0, 4) + "-12-31";
    if (to > range.to) to = range.to;
    out.push({
      from,
      to,
      name:
        unit === "year"
          ? from.slice(0, 4)
          : unit === "month"
            ? months[+from.slice(5, 7) - 1] + "/" + from.slice(2, 4)
            : date(from).slice(0, 5),
    });
    from = add(to, 1);
  }
  return out;
}
export const ages = [
  "0 a 7 dias",
  "8 a 15 dias",
  "16 a 30 dias",
  "31 a 60 dias",
  "61 a 90 dias",
  "Mais de 90 dias",
];
export const bands = ["Até 7 dias", "8 a 30 dias", "31 a 90 dias", "Mais de 90 dias"];
export const ageIndex = (r: Row, compact = false) =>
  (compact ? [7, 30, 90, Infinity] : [7, 15, 30, 60, 90, Infinity]).findIndex((n) => r.idade! <= n);
export const rate = (x: number, n: number) => (n ? Math.round((1000 * x) / n) / 10 : null);
export const minutes = (rows: Row[]) => rows.reduce((s, r) => s + (r.minutos || 0), 0);
export const good = (r: Row) => r.nota! >= 4;
export const onTime = (r: Row) => r.sla_solucao === "no prazo";
export const answered = (r: Row) => r.sla_resposta === "no prazo";
export function group(rows: Row[], field: keyof Ticket) {
  const result = new Map<string, Row[]>();
  for (const r of rows) {
    const key = String(r[field]);
    if (!result.has(key)) result.set(key, []);
    result.get(key)!.push(r);
  }
  return [...result.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "pt-BR"));
}
export function byAuthor(rows: Row[]) {
  const result = new Map<string, Row[]>();
  for (const r of rows)
    for (const [p, m] of r.partes!) {
      if (!result.has(p)) result.set(p, []);
      result.get(p)!.push({ ...r, minutos: m, apontou: p });
    }
  return [...result.entries()];
}
const published: Record<string, number> = { "2026-09": 1135.2, "2026-10": 1320, "2026-11": 1214.7 };
function capacity(range: Range, today: string, personal: boolean) {
  const fixed = new Set<string>();
  const inside = (s: string) => s >= range.from && s <= range.to;
  let available = 0;
  if (!personal)
    for (const [m, h] of Object.entries(published))
      if (inside(m + "-01") && inside(add(month(m + "-01", 1), -1)) && today > add(month(m + "-01", 1), -1)) {
        fixed.add(m);
        available += h;
      }
  return { fixed, publishedHours: available };
}

export type SupportHours = { today: string; days: { date: string; minutes: number; people: number }[] };
export function teamEffectiveness({ today, days }: SupportHours, range: Range) {
  const { fixed, publishedHours } = capacity(range, today, false);
  let minutes = 0, workdays = 0;
  for (const row of days) {
    if (row.date < range.from || row.date > range.to || row.date >= today) continue;
    minutes += row.minutes;
    if (!fixed.has(row.date.slice(0, 7))) workdays += row.people;
  }
  const available = publishedHours + workdays * 8.8;
  const hours = minutes / 60;
  return { available, hours, percentage: rate(hours, available) };
}

export function measures(feed: Feed, f: Filters) {
  const all = new Map(feed.tickets.map((t) => [t.ticket, t]));
  const scoped = new Map(
    feed.tickets
      .filter(
        (t) =>
          t.conta_indicador &&
          (["cliente", "equipe", "responsavel"] as const).every((k) => !f[k].length || f[k].includes(t[k])),
      )
      .map((t) => [t.ticket, t]),
  );
  const today = feed.position.slice(0, 10);
  const tasks = feed.apont_ticket.filter(
    (a) =>
      a.data < today && a.data >= "2026-06-01" && (!f.responsavel.length || f.responsavel.includes(a.pessoa)),
  );
  return (range: Range) => {
    const inside = (s: string) => s >= range.from && s <= range.to;
    const open: Row[] = [],
      done: Row[] = [],
      reopen: Row[] = [],
      back: Row[] = [],
      csat: Row[] = [];
    for (const t of scoped.values()) {
      if (inside(t.aberto_em)) open.push(t);
      if (t.resolvido_em && inside(t.resolvido_em)) done.push(t);
      if (t.reaberturas)
        for (const e of t.reaberturas.split(";")) {
          const [d, por] = e.split(":");
          if (inside(d)) reopen.push({ ...t, reaberto: d, por });
        }
    }
    for (const a of feed.csat) {
      const t = scoped.get(a.ticket);
      if (t && inside(a.avaliado_em) && a.nota >= 1 && a.nota <= 5)
        csat.push({ ...t, nota: a.nota, avaliado: a.avaliado_em });
    }
    for (const a of feed.permanencia) {
      if (a.de > range.to || (a.ate && a.ate <= range.to)) continue;
      const t = scoped.get(a.ticket);
      if (t) back.push({ ...t, idade: days(t.aberto_em, range.to), controle: a.controle, desde: a.de });
    }
    const support = back.filter((r) => r.controle === "Suporte").sort((a, b) => a.idade! - b.idade!);
    const old = support.filter((t) => t.idade! > 30);
    const mid = support.length / 2;
    const median = mid ? (support[Math.floor(mid)].idade! + support[Math.ceil(mid) - 1].idade!) / 2 : null;
    const sla = done.filter((t) => t.sla_solucao),
      resp = open.filter((t) => t.sla_resposta);
    const { fixed, publishedHours } = capacity(range, today, !!f.responsavel.length);
    const workdays = new Set<string>(), tickets = new Map<string, Row>();
    for (const a of tasks) {
      if (!inside(a.data)) continue;
      const t = all.get(a.ticket);
      if (!t) continue;
      if (a.util && !fixed.has(a.data.slice(0, 7))) workdays.add(a.pessoa + "|" + a.data);
      if (!tickets.has(a.ticket)) tickets.set(a.ticket, { ...t, minutos: 0, partes: new Map() });
      const r = tickets.get(a.ticket)!;
      r.minutos! += a.minutos;
      r.partes!.set(a.pessoa, (r.partes!.get(a.pessoa) || 0) + a.minutos);
    }
    const ef = [...tickets.values()];
    for (const r of ef)
      r.apontou = [...r.partes!]
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k)
        .join(", ");
    const available = publishedHours + workdays.size * 8.8;
    const hours = minutes(ef) / 60;
    const ratios = {
      sla: rate(sla.filter(onTime).length, sla.length),
      resp: rate(resp.filter(answered).length, resp.length),
      csat: rate(csat.filter(good).length, csat.length),
      ef: rate(hours, available),
      aging: rate(old.length, support.length),
    };
    return {
      range,
      open,
      done,
      back,
      support,
      old,
      median,
      csat,
      reopen,
      sla,
      resp,
      ef,
      hours,
      available,
      ratios,
    };
  };
}
export type Summary = ReturnType<ReturnType<typeof measures>>;
export type Metric = "open" | "done" | "back" | "flow" | "sla" | "resp" | "csat" | "ef" | "reopen";
export function records(s: Summary, m: Metric): Row[] {
  return m === "flow"
    ? [
        ...s.open.map((t) => ({ ...t, movimento: "Aberto" })),
        ...s.done.map((t) => ({ ...t, movimento: "Resolvido" })),
      ]
    : s[m];
}

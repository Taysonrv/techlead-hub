import { personLabels } from "./filterOptions";
import { useContext, useId, type ReactNode, type CSSProperties } from "react";
import {
  group,
  minutes,
  byAuthor,
  ageIndex,
  bands,
  rate,
  label,
  type Row,
  type Metric,
  type Range,
  type Summary,
} from "./model";
import { Scope, blue, green, red, teal, ageColors, gold, nf, pct, type Action } from "./presentation";
export function Pick({
  rows,
  name,
  kind,
  range,
  children,
  className = "",
  style,
  title,
}: Action & { children: ReactNode; className?: string; style?: CSSProperties; title?: string }) {
  const { select, selected } = useContext(Scope);
  return (
    <button
      type="button"
      className={"si-pick " + className}
      onClick={() => select({ rows, name, kind, range })}
      aria-pressed={selected === name}
      data-count={rows.length}
      aria-label={title ?? name + " · " + nf(rows.length)}
      data-hint={title ?? name + " · " + nf(rows.length)}
      style={style}
    >
      {children}
    </button>
  );
}
export function Dot({ color }: { color: string }) {
  return <i className="si-dot" style={{ backgroundColor: color }} />;
}
export function Pie({ parts, size = 196 }: { parts: Part[]; size?: number }) {
  const { select, selected } = useContext(Scope);
  const total = parts.reduce((s, p) => s + p.rows.length, 0);
  if (!total) return <div className="si-empty">Sem dados</div>;
  const point = (a: number, r = 99) => [100 + Math.sin(a) * r, 100 - Math.cos(a) * r];
  let sum = 0;
  return (
    <svg className="si-pie" style={{ maxWidth: size }} viewBox="0 0 200 200">
      {parts.map(({ rows, color, name }) => {
        if (!rows.length) return null;
        const a = (sum / total) * 2 * Math.PI,
          b = ((sum += rows.length) / total) * 2 * Math.PI;
        const [x, y] = point((a + b) / 2, rows.length === total ? 0 : 68);
        const share = (rows.length * 100) / total;
        const hit = () => select({ rows, name });
        return (
          <g
            key={name}
            tabIndex={0}
            role="button"
            data-count={rows.length}
            aria-pressed={selected === name}
            aria-label={name + " " + rows.length}
            data-hint={name + " · " + rows.length + " (" + pct(rate(rows.length, total)) + ")"}
            onClick={hit}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                hit();
              }
            }}
          >
            {share === 100 ? (
              <circle cx={100} cy={100} r={99} fill={color} />
            ) : (
              <path d={`M100,100 L${point(a)} A99 99 0 ${share > 50 ? 1 : 0} 1 ${point(b)} Z`} fill={color} />
            )}
            {share >= 8 && (
              <text x={x} y={y} dy=".33em" textAnchor="middle" fill="white" fontSize="12" fontWeight={700}>
                {Math.round(share)}%
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
export type Part = { name: string; color: string; rows: Row[]; kind?: Metric };
export function Keys({ parts, range }: { parts: Part[]; range?: Range }) {
  return (
    <div className="si-keys">
      {parts.map((p) => (
        <Pick key={p.name} {...p} range={range}>
          <Dot color={p.color} />
          {p.name}
        </Pick>
      ))}
    </div>
  );
}
export function Values({ parts, total }: { parts: Part[]; total: number }) {
  return (
    <div className="si-values">
      {parts.map((p) => (
        <Pick key={p.name} {...p}>
          <Dot color={p.color} />
          <span>{p.name}</span>
          <b>{nf(p.rows.length)}</b>
          <small>{pct(rate(p.rows.length, total))}</small>
        </Pick>
      ))}
    </div>
  );
}
type Category = { name: string; parts: Part[]; range?: Range; hint?: string };
export function Columns({ groups, stack = false }: { groups: Category[]; stack?: boolean }) {
  const highest = Math.max(
    1,
    ...groups.map((c) =>
      stack ? c.parts.reduce((s, p) => s + p.rows.length, 0) : Math.max(...c.parts.map((p) => p.rows.length)),
    ),
  );
  const unit = 10 ** Math.floor(Math.log10(highest / 4));
  const tick = Math.max(1, Math.ceil(highest / (unit * 4)) * unit);
  const top = tick * Math.ceil(highest / tick);
  const people = !stack && groups[0]?.parts.length > 2 ? personLabels(groups.map((g) => g.name)) : undefined;
  if (!groups.length) return <div className="si-empty">Sem registros no período</div>;
  const columnWidth = people ? 104 : stack || groups[0].parts.length === 1 ? 29 : 54;
  return (
    <div className="si-plot">
      <div
        className="si-columns"
        style={{
          minWidth: columnWidth === 29 && groups.length <= 12 ? 0 : groups.length * columnWidth + 8,
        }}
      >
        {Array.from({ length: Math.round(top / tick) + 1 }, (_, i) => (
          <div className="si-gridline" key={i} style={{ bottom: ((i * tick) / top) * 100 + "%" }}>
            <span>{nf(i * tick)}</span>
          </div>
        ))}
        {groups.map(({ name, parts, range, hint }) => {
          const total = parts.flatMap((p) => p.rows);
          const title = hint ?? name + "\n" + parts.map((p) => p.name + " · " + p.rows.length).join("\n");
          return (
            <div className={"si-column " + (stack ? "stack" : "")} key={range?.from ?? name} data-hint={title}>
              {parts.map((p) => (
                <Pick
                  key={p.name}
                  rows={p.rows}
                  name={name + " · " + p.name}
                  kind={p.kind}
                  range={range}
                  title={title}
                  style={{
                    height: (100 * p.rows.length) / top + "%",
                    backgroundColor: p.color,
                    color: p.color === gold || p.color === ageColors[0] ? "#192531" : "white",
                  }}
                >
                  {(!stack || p.rows.length / top > 0.095) && p.rows.length > 0 && (
                    <span>{nf(p.rows.length)}</span>
                  )}
                </Pick>
              ))}
              {stack && (
                <Pick
                  className="si-sum"
                  name={name + " · total"}
                  rows={total}
                  range={range}
                  style={{ bottom: (100 * total.length) / top + "%" }}
                >
                  {nf(total.length)}
                </Pick>
              )}
              <small data-hint={name} aria-label={name}>
                {people?.get(name) ?? name}
              </small>
            </div>
          );
        })}
      </div>
    </div>
  );
}
export type Point = Summary & { name: string };
export function Area({
  points,
  field,
  target,
}: {
  points: Point[];
  field: keyof Summary["ratios"];
  target?: number;
}) {
  const id = useId();
  const values = points.flatMap((p, i) => {
    const v = p.ratios[field];
    return v === null ? [] : [{ p, v, i }];
  });
  if (!values.length) return <div className="si-empty">Sem medições no intervalo</div>;
  const min = Math.max(
    0,
    Math.floor(Math.min(...values.map((t) => t.v), target ?? 100) / 10) * 10 - (field === "aging" ? 10 : 0),
  );
  const max = Math.max(
    min + 10,
    field === "aging" ? Math.ceil(Math.max(...values.map((t) => t.v), target ?? 0) / 10) * 10 : 100,
    ...values.map((t) => Math.ceil(t.v / 10) * 10),
  );
  const x = (i: number) => (points.length === 1 ? 50 : (i * 100) / (points.length - 1));
  const y = (v: number) => ((max - v) * 100) / (max - min);
  const sections: (typeof values)[] = [];
  for (const v of values) {
    if (!sections.length || sections.at(-1)!.at(-1)!.i + 1 !== v.i) sections.push([]);
    sections.at(-1)!.push(v);
  }
  const color = field === "aging" ? ageColors[2] : blue;
  return (
    <div className="si-plot">
      <div className="si-area" style={{ minWidth: points.length <= 12 ? 0 : points.length * 38 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="si-gridline" key={i} style={{ bottom: i * 25 + "%" }}>
            <span>{Number((min + ((max - min) * i) / 4).toFixed(1)).toLocaleString("pt-BR")}%</span>
          </div>
        ))}
        {target != null && (
          <div className="si-target" data-hint={"Meta " + target + "%"} style={{ top: y(target) + "%" }} />
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor={color} stopOpacity=".32" />
              <stop offset="1" stopColor={color} stopOpacity=".07" />
            </linearGradient>
          </defs>
          {sections.map((g) => {
            const d = g.map(({ v, i }, j) => (j ? "L" : "M") + x(i) + "," + y(v)).join(" ");
            return (
              <g key={g[0].i}>
                <path
                  d={d + " L" + x(g.at(-1)!.i) + ",100 L" + x(g[0].i) + ",100 Z"}
                  fill={"url(#" + id + ")"}
                />
                <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </svg>
        {points.map((p, i) => (
          <small className={i % 2 ? "" : "si-skip"} key={p.range.from} style={{ left: x(i) + "%" }}>
            {p.name}
          </small>
        ))}
        {values.map(({ p, v, i }) => (
          <Pick
            key={i}
            rows={field === "aging" ? p.support : p[field]}
            name={label(p.range) + " · " + pct(v)}
            range={p.range}
            className="si-point"
            title={label(p.range) + " · " + pct(v)}
            style={{ left: x(i) + "%", top: y(v) + "%", backgroundColor: color }}
          >
            <span>{pct(v)}</span>
          </Pick>
        ))}
      </div>
    </div>
  );
}
export function Segments({
  parts,
  total,
  base,
  range,
}: {
  parts: Part[];
  total: number;
  base: string;
  range?: Range;
}) {
  return (
    <div className="si-segments">
      {parts.map(
        (p) =>
          p.rows.length > 0 && (
            <Pick
              key={p.name}
              name={base + " · " + p.name}
              rows={p.rows}
              range={range}
              style={{
                background: p.color,
                width: (100 * p.rows.length) / total + "%",
                color: [gold, ageColors[0]].includes(p.color) ? "#172630" : "#fff",
              }}
            >
              <span>{p.rows.length}</span>
            </Pick>
          ),
      )}
    </div>
  );
}
export function Breakdown({
  rows,
  field,
  kind,
  split,
  compact = false,
}: {
  rows: Row[];
  field: "cliente" | "categoria" | "responsavel";
  kind: Metric;
  split?: (r: Row) => boolean;
  compact?: boolean;
}) {
  const hours = kind === "ef";
  const data = hours && field === "responsavel" ? byAuthor(rows) : group(rows, field);
  const value = (r: Row[]) => (hours ? minutes(r) / 60 : r.length);
  if (hours) data.sort((a, b) => value(b[1]) - value(a[1]));
  const people = field === "responsavel" ? personLabels(data.map(([key]) => key)) : undefined;
  const max = value(data[0]?.[1] ?? []) || 1;
  const heading =
    field === "responsavel"
      ? hours
        ? "Por quem apontou"
        : "Por responsável"
      : field === "cliente"
        ? "Por cliente"
        : "Por categoria";
  return (
    <div className={"si-break " + (compact ? "compact" : "")} data-field={field}>
      {compact && <strong>{heading}</strong>}
      {data.map(([key, r]) => {
        const base = heading + " · " + key;
        const parts =
          kind === "back"
            ? bands.map((name, i) => ({
                name,
                color: ageColors[i],
                rows: r.filter((t) => ageIndex(t, true) === i),
              }))
            : split
              ? [
                  { name: kind === "csat" ? "Notas 4 e 5" : "No prazo", color: green, rows: r.filter(split) },
                  {
                    name: kind === "csat" ? "Notas 1 a 3" : "Fora do prazo",
                    color: red,
                    rows: r.filter((t) => !split(t)),
                  },
                ]
              : [];
        return (
          <div className="si-bar" key={key}>
            <Pick name={base} rows={r} title={key}>
              {people?.get(key) ?? key}
            </Pick>
            {parts.length ? (
              <Segments parts={parts} total={max} base={base} />
            ) : (
              <Pick
                name={base}
                rows={r}
                className="si-track"
                title={base + " · " + nf(value(r), hours ? 1 : 0) + (hours ? " h" : "")}
              >
                <i style={{ width: (100 * value(r)) / max + "%", background: kind === "done" ? teal : blue }} />
              </Pick>
            )}
            <Pick name={base} rows={r}>
              <b>{nf(value(r))}</b>
            </Pick>
          </div>
        );
      })}
      {!data.length && <div className="si-empty">Sem registros</div>}
    </div>
  );
}

import { createContext } from "react";
import type { Metric, Range, Row } from "./model";
export const blue = "#257de0",
  orange = "#f47230",
  teal = "#00b894",
  purple = "#6f5bd0",
  gold = "#f2a600",
  pink = "#ee7fac",
  green = "#12805a",
  red = "#c93a3a";
export const colors = [blue, orange, teal, pink, gold, purple, "#607d8b", "#26a69a"];
export const ageColors = ["#aebccb", "#6f8499", "#e09b1a", red];
export const nf = (n: number | null | undefined, d = 0) =>
  n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (n: number | null) => (n == null ? "—" : nf(n, 1) + "%");
export type Card = Exclude<Metric, "reopen"> | "agents" | "customers" | "categories";
export const metric = (c: Card): Metric =>
  c === "agents" ? "done" : c === "customers" || c === "categories" ? "open" : c;
export type Selection = { rows: Row[]; name: string; kind: Metric; range?: Range };
export type Action = Omit<Selection, "kind"> & { kind?: Metric };
export const Scope = createContext<{ select: (x: Action) => void; selected?: string }>({ select: () => {} });

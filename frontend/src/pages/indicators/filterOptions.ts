import type { Filters, Feed } from "./model";

export const normalizeLabel = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();

// Apenas a seleção de pessoas muda. O histórico continua compondo os totais oficiais.
const formerOwners = new Set([
  "DAYANE LEMOS SILVA",
  "GLAYCON BRENNER CUNHA SOARES REIS",
  "JOAO VICTOR GARCIA E SILVA",
]);
export const selectableOwner = (name: string) => !formerOwners.has(normalizeLabel(name));
export const dimensions = ["cliente", "equipe", "responsavel"] as const;
export type Dimensions = Record<(typeof dimensions)[number], string>;
export type Options = Pick<Filters, (typeof dimensions)[number]>;
export const clearDimensions = (): Options => ({ cliente: [], equipe: [], responsavel: [] });

export function choices(rows: Dimensions[], authors: string[] = []): Options {
  const sorted = (items: string[]) =>
    [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    cliente: sorted(rows.map((t) => t.cliente)),
    equipe: sorted(rows.map((t) => t.equipe)),
    responsavel: sorted([...rows.map((t) => t.responsavel), ...authors].filter(selectableOwner)),
  };
}

export function indicatorOptions(feed: Feed) {
  return choices(
    feed.tickets.filter((t) => t.conta_indicador),
    feed.apont_ticket.map((a) => a.pessoa),
  );
}

// Os dois serviços usam identificadores iguais, mas podem abreviar cliente e equipe de formas diferentes.
export function operationalRows<
  T extends {
    movideskId: number;
    client?: string | null;
    owner?: string | null;
    team?: string | null;
    ownerTeam?: string | null;
  },
>(tickets: T[], feed?: Feed | null) {
  const index = new Map(feed?.tickets.filter((t) => t.conta_indicador).map((t) => [String(t.ticket), t]));
  return tickets.map((ticket) => {
    const match = index.get(String(ticket.movideskId));
    const rawOwner = ticket.owner?.trim() || "Sem responsável";
    return {
      ticket,
      cliente: match?.cliente || ticket.client?.trim() || "Sem cliente informado",
      equipe: match?.equipe || ticket.ownerTeam?.trim() || ticket.team?.trim() || "Sem equipe",
      responsavel:
        match && normalizeLabel(match.responsavel) === normalizeLabel(rawOwner) ? match.responsavel : rawOwner,
    };
  });
}
export function matches(row: Dimensions, filters: Options) {
  return dimensions.every((k) => !filters[k].length || filters[k].includes(row[k]));
}

// Nomes abreviados servem só para leitura. Agrupamento e seleção usam sempre o valor original.
export function personLabels(names: string[]) {
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const name of new Set(names)) {
    const parts = name.trim().split(/\s+/);
    const short = parts.length > 2 ? parts[0] + " " + parts.at(-1) : name;
    const label =
      short === short.toUpperCase()
        ? short.toLocaleLowerCase("pt-BR").replace(/(^|[\s-])\p{L}/gu, (c) => c.toLocaleUpperCase("pt-BR"))
        : short;
    const key = normalizeLabel(label);
    labels.set(name, label);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [name, label] of labels) {
    if (counts.get(normalizeLabel(label))! > 1) labels.set(name, name);
  }
  return labels;
}

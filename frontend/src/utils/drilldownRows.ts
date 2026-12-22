export type TicketRow = {
  id?: string | number;
  movideskId?: string | number | null;
  protocol?: string | null;
  subject?: string | null;
  client?: string | null;
  owner?: string | null;
  status?: string | null;
  baseStatus?: string | null;
  category?: string | null;
  urgency?: string | null;
  service?: string | null;
};

export type TicketDrilldownFilters = { query: string; status: "all" | "open" | "closed" };

const searchable = (value: unknown) => String(value ?? "").toLocaleLowerCase("pt-BR")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function drilldownRows<T extends TicketRow>(tickets:T[], {query,status}:TicketDrilldownFilters,
  isOpen:(row:T)=>boolean, matches?: (row:T, term:string)=>boolean) {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    const search = searchable(term).replace(/^#\s*(?=\d)/, "");
    return tickets.filter(ticket => {
      if (status === "open" && !isOpen(ticket)) return false;
      if (status === "closed" && isOpen(ticket)) return false;
      if (term && matches) return matches(ticket, term);
      return !term || [ticket.movideskId, ticket.protocol, ticket.subject, ticket.client, ticket.owner, ticket.status, ticket.category, ticket.service]
        .some(value => searchable(value).includes(search));
    });
}

/** Only show a separate protocol when it adds information to the ticket number. */
export function separateProtocol(ticket?: Pick<TicketRow, "movideskId" | "protocol"> | null) {
  const value = ticket?.protocol?.trim();
  return value && value.replace(/^#\s*/, "") !== String(ticket?.movideskId) ? value : undefined;
}

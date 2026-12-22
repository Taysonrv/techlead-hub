export type TicketRow = {
  id?: string | number;
  movideskId?: string | number | null;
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

export function drilldownRows<T extends TicketRow>(tickets:T[], {query,status}:TicketDrilldownFilters,
  isOpen:(row:T)=>boolean, matches?: (row:T, term:string)=>boolean) {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return tickets.filter(ticket => {
      if (status === "open" && !isOpen(ticket)) return false;
      if (status === "closed" && isOpen(ticket)) return false;
      if (term && matches) return matches(ticket, term);
      return !term || [ticket.movideskId, ticket.subject, ticket.client, ticket.owner, ticket.status, ticket.category, ticket.service]
        .some(value => String(value ?? "").toLocaleLowerCase("pt-BR").includes(term));
    });
}

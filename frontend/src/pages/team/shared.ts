import type { DeliveryTicket } from "../../utils/clientDeliveries";
import type { buildTeamResults, TeamTicket } from "../../utils/teamResultsAnalytics";

export type Ticket = TeamTicket & DeliveryTicket & {
  team?: string | null;
  ownerTeam?: string | null;
  subject?: string | null;
  client?: string | null;
  service?: string | null;
  serviceFirstLevel?: string | null;
  serviceSecondLevel?: string | null;
  taskNumber?: number | null;
  taskStatus?: string | null;
  deliveredVersion?: string | null;
};
export type Props = {
  results: ReturnType<typeof buildTeamResults<Ticket>>;
  inspect: (title: string, tickets: Ticket[]) => void;
};
export const date = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
export const interval = (start: Date, end: Date) => date(start) === date(end) ? date(start) : date(start) + " a " + date(end);
export const pct = (n: number | null) => n == null ? "—" : n.toLocaleString("pt-BR", {maximumFractionDigits: 1}) + "%";
export const number = (n: number) => n.toLocaleString("pt-BR");
export const columns = { display: "grid", alignItems: "stretch", gap: 2, gridTemplateColumns: { xs: "minmax(0,1fr)", lg: "repeat(2,minmax(0,1fr))" } };
export const palette = ["var(--hub-green)", "var(--hub-cyan)", "var(--hub-warning)", "var(--hub-violet)",
  "var(--hub-accent-blue)", "var(--hub-error)", "var(--hub-text-muted)"];

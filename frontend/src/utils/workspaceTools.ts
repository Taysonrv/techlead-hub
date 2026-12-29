type QueueTicket = { category?: string|null; isWithSimer?: boolean; baseStatus: string | null; urgency: string | null; dueDate: string | null; slaSolutionDueDate?: string | null; slaPaused?: boolean | null };
const normalized = (v: string | null) => v?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
export const queueNames = { abertos: "Backlog atual", criticos: "Críticos", parados: "Parados", prazo: "Vencidos ou a vencer em 24 horas" };
export type Queue = keyof typeof queueNames;

export function solutionDeadline(ticket: Pick<QueueTicket, "category" | "slaPaused" | "slaSolutionDueDate" | "dueDate">) {
  return ticket.slaPaused || normalized(ticket.category??null)==="evolucao" ? null : (ticket.slaSolutionDueDate ?? ticket.dueDate);
}

export function inQueue(ticket: QueueTicket, queue: Queue, now: number) {
  const status = normalized(ticket.baseStatus);
  if (!ticket.isWithSimer || !status || !["new", "inattendance", "stopped"].includes(status)) return false;
  if (queue === "parados") return status === "stopped";
  if (queue === "criticos") return !!normalized(ticket.urgency)?.includes("critic");
  if (queue === "prazo") {
    const due = solutionDeadline(ticket);
    return !!due && Date.parse(due) <= now + 86400000;
  }
  return true;
}

export function deadlineLabel(due: string | null, now: number) {
  const diff = Date.parse(due ?? "") - now;
  if (!Number.isFinite(diff)) return "";
  const minutes = Math.ceil(Math.abs(diff) / 60000);
  if (!minutes) return "Vence agora";
  const time = minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
  return (diff > 0 ? "Em " : "Há ") + time;
}

export function variation(current: number, previous: number) {
  if (!previous) return current ? "sem base anterior" : "sem movimento";
  return ((current - previous) / previous).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
}

export function readLocal<T>(key: string, fallback: T, session = false): T {
  try { return JSON.parse((session ? sessionStorage : localStorage).getItem(key) ?? "null") ?? fallback; }
  catch { return fallback; }
}
export function writeLocal(key: string, value: unknown, session = false) {
  try { (session ? sessionStorage : localStorage).setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}
type Recent = { label: string; path: string };
export function recents(userId?: number) {
  const items = readLocal<Recent[]>("hub:recent:" + userId, [], true);
  return Array.isArray(items) ? items.filter(x => x && typeof x.label === "string" && /^\/[a-z0-9-]+(\/[a-z0-9-]+)*\?/i.test(x.path)) : [];
}
export function remember(userId: number | undefined, label: string, path: string) {
  if (userId) writeLocal("hub:recent:" + userId, [{ label, path }, ...recents(userId).filter(x => x.path !== path)].slice(0, 12), true);
}

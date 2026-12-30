export type PopupCandidate = { key: string; kind: string; occurredAt: string };
const RECENT = 5 * 60_000;
const MAX_SYNC_DELAY = 60 * 60_000;

// The first successful feed is a baseline. Later syncs can deliver older Azure/Movidesk events.
export function recordPopupArrivals(previous: Map<string, number> | null, items: PopupCandidate[], now: number) {
  const arrivals = new Map(previous);
  for (const item of items) {
    if (arrivals.has(item.key)) continue;
    const occurred = Date.parse(item.occurredAt);
    const age = now - occurred;
    const newArrival = previous !== null && age >= 0 && age < MAX_SYNC_DELAY &&
      !["USER_ONLINE", "CHAT_MESSAGE", "CHAT_MENTION", "MEETING_REMINDER"].includes(item.kind);
    arrivals.set(item.key, newArrival ? now : occurred);
  }
  return arrivals.size > 500 ? new Map([...arrivals].slice(-500)) : arrivals;
}

export function selectPopupCandidates<T extends PopupCandidate>(
  items: T[], shown: Set<string>, now: number, capacity: number,
  arrivals?: ReadonlyMap<string, number> | null, failed?: ReadonlySet<string>,
) {
  const timestamp = (item: T) => arrivals?.get(item.key) ?? Date.parse(item.occurredAt);
  return items.filter(item => {
    const age = now - timestamp(item);
    return !shown.has(item.key) && item.kind !== "USER_ONLINE" && age >= 0 &&
      age < (failed?.has(item.key) ? MAX_SYNC_DELAY : RECENT);
  }).sort((a, b) => timestamp(b) - timestamp(a)).slice(0, Math.max(0, capacity));
}

export function implementationNotificationPath(key: string, userId: number | null) {
  const match = /^impl:(\d+):(ticket|task|resumo):(\d+):[\w.:-]+$/.exec(key);
  if (!match || !userId || Number(match[1]) !== userId || !Number.isSafeInteger(+match[3]) || +match[3] <= 0) return null;
  return `/implantacao?${match[2]}=${match[3]}`;
}

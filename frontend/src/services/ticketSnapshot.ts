import { api } from "./api";
import { SnapshotCache } from "./snapshotCache";

import type { Portfolio } from "../utils/portfolio";

function createCache(portfolio: Portfolio) {
  return new SnapshotCache<unknown>(async () => {
    const response = await api.get<unknown[]>("/dashboard/tickets", { params: { portfolio }, timeout: 60_000 });
    if (!Array.isArray(response.data)) throw new Error("A consulta de tickets retornou uma resposta inválida.");
    return response.data;
  });
}

const caches = {
  production: createCache("production"),
  implementation: createCache("implementation"),
  all: createCache("all"),
};

/** Shared snapshot, refreshed after imports and isolated from previous sessions. */
export async function getTicketSnapshot<T>(portfolio: Portfolio = "production"): Promise<T[]> {
  return caches[portfolio].get() as Promise<T[]>;
}

export function getTicketSnapshotState(portfolio: Portfolio = "production") { return caches[portfolio].state(); }

export function invalidateTicketSnapshot() {
  Object.values(caches).forEach(cache => cache.refresh());
  window.dispatchEvent(new Event("techlead-hub:tickets-changed"));
}

window.addEventListener("techlead-hub:session-changed", () => Object.values(caches).forEach(cache => cache.invalidate()));

const subscribers = new Set<() => void>();
let refreshTimer: number | null = null;
let listenersInstalled = false;

function notifySubscribers() {
  if (document.visibilityState !== "visible") return;
  subscribers.forEach(refresh => refresh());
}

function onVisibilityChange() {
  if (document.visibilityState === "visible") notifySubscribers();
}

function installRefreshListeners() {
  if (listenersInstalled) return;
  listenersInstalled = true;
  window.addEventListener("focus", notifySubscribers);
  window.addEventListener("techlead-hub:tickets-changed", notifySubscribers);
  window.addEventListener("techlead-hub:backend-available", notifySubscribers);
  document.addEventListener("visibilitychange", onVisibilityChange);
  refreshTimer = window.setInterval(notifySubscribers, 30_000);
}

function removeRefreshListeners() {
  if (!listenersInstalled || subscribers.size) return;
  listenersInstalled = false;
  if (refreshTimer !== null) window.clearInterval(refreshTimer);
  refreshTimer = null;
  window.removeEventListener("focus", notifySubscribers);
  window.removeEventListener("techlead-hub:tickets-changed", notifySubscribers);
  window.removeEventListener("techlead-hub:backend-available", notifySubscribers);
  document.removeEventListener("visibilitychange", onVisibilityChange);
}

export function subscribeTicketSnapshotRefresh(refresh: () => void) {
  subscribers.add(refresh);
  installRefreshListeners();
  return () => {
    subscribers.delete(refresh);
    removeRefreshListeners();
  };
}

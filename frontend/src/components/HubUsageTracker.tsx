import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { canAccessRoutine } from "../utils/routineAccess";

const PATH_PERMISSIONS: Readonly<Record<string, string | null>> = {
  "/visao-operacional": "dashboard",
  "/visao-operacional/indicadores": "management",
  "/visao-operacional/resultados-equipe": "dashboard",
  "/visao-operacional/desempenho": "performance",
  "/operacao/tickets": "tickets",
  "/operacao/minha-operacao": "my-operation",
  "/pendencias-riscos": "attention",
  "/pendencias-riscos/qualidade": "data-quality",
  "/chat": null,
  "/servicos": "services",
  "/investigacao": null,
  "/analise-atendimento": "tickets",
  "/problemas-conhecidos": "known-problems",
  "/implantacao": "implementation",
  "/gestao-inteligencia": "dashboard",
  "/gestao-inteligencia/inteligencia": "dashboard",
  "/gestao-inteligencia/coordenacao": "coordination",
  "/gestao-inteligencia/lideranca": "technical-leadership",
  "/analistas": "analysts",
  "/clientes": "clients",
  "/correcoes": "corrections",
  "/evolucoes": "evolutions",
  "/apoios": "support",
  "/versoes": "versions",
  "/conhecimento": "knowledge",
  "/relatorios": "reports",
  "/configuracoes": null,
  "/perfil": null,
  "/sobre": null,
};

const HEARTBEAT_MS = 30_000;
const IDLE_MS = 5 * 60_000;
const interactionEvents = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

function startTracking() {
  const trackerId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, "0")).join("");
  let sequence = 0;
  let routine: string | null = null;
  let lastRoutine: string | null = null;
  let lastObservationAt = -Infinity;
  let lastInteractionAt = -Infinity;
  let idleTimer: number | undefined;
  let focused = document.hasFocus();

  const inForeground = () => focused && document.visibilityState === "visible";

  function report() {
    const now = performance.now();
    const active = inForeground() && now - lastInteractionAt < IDLE_MS ? routine : null;
    if (lastRoutine === active && (!active || now - lastObservationAt < 1_000)) return;
    const resumed = active !== null && lastRoutine === null;
    lastRoutine = active;
    lastObservationAt = now;
    void api.post("/hub-usage/activity", { trackerId, sequence: ++sequence, routine: active, resumed }, { timeout: 8_000 })
      .catch(() => undefined);
  }

  function checkIdle() {
    const remaining = IDLE_MS - (performance.now() - lastInteractionAt);
    idleTimer = remaining > 0 ? window.setTimeout(checkIdle, remaining) : undefined;
    if (idleTimer === undefined) report();
  }

  function interact() {
    if (!routine || !inForeground()) return;
    lastInteractionAt = performance.now();
    if (idleTimer !== undefined) return;
    idleTimer = window.setTimeout(checkIdle, IDLE_MS);
    report();
  }

  const onFocus = () => {
    focused = true;
    interact();
    report();
  };
  const onBlur = () => {
    focused = false;
    report();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible" && document.hasFocus()) onFocus();
    else onBlur();
  };
  const timer = window.setInterval(report, HEARTBEAT_MS);
  interactionEvents.forEach(event => window.addEventListener(event, interact, { passive: true }));
  window.addEventListener("focus", onFocus);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", onBlur);
  window.addEventListener("pageshow", onVisibility);
  window.addEventListener("online", report);
  document.addEventListener("visibilitychange", onVisibility);

  return {
    setRoutine(next: string | null) {
      routine = next;
      interact();
      report();
    },
    dispose() {
      window.clearInterval(timer);
      window.clearTimeout(idleTimer);
      interactionEvents.forEach(event => window.removeEventListener(event, interact));
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", onBlur);
      window.removeEventListener("pageshow", onVisibility);
      window.removeEventListener("online", report);
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

export function HubUsageTracker() {
  const { pathname } = useLocation();
  const { user, authenticated } = useAuth();
  const userId = authenticated ? user?.id : undefined;
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  const permission = PATH_PERMISSIONS[path];
  const routine = user && Object.hasOwn(PATH_PERMISSIONS, path) && (!permission || canAccessRoutine(user, permission))
    ? path : null;
  const tracking = useRef<ReturnType<typeof startTracking> | null>(null);

  useEffect(() => {
    if (!userId) return;
    const tracker = startTracking();
    tracking.current = tracker;
    return () => {
      tracker.dispose();
      tracking.current = null;
    };
  }, [userId]);

  useEffect(() => {
    tracking.current?.setRoutine(routine);
  }, [userId, routine]);

  return null;
}

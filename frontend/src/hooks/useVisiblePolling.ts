import { useEffect, useRef } from "react";

/** Polls while visible, with an optional refresh as soon as the page regains focus. */
export function useVisiblePolling(
  refresh: () => void | Promise<void>,
  intervalMs: number,
  { refreshOnFocus = true }: { refreshOnFocus?: boolean } = {},
) {
  const refreshRef = useRef(refresh);
  const lastRunRef = useRef(0);

  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  useEffect(() => {
    let running = false;
    const run = (force = false) => {
      if (document.visibilityState !== "visible" || running) return;
      const now = Date.now();
      if (now - lastRunRef.current < (force ? 3_000 : intervalMs - 1_000)) return;
      lastRunRef.current = now;
      running = true;
      void (async () => {
        try {
          await refreshRef.current();
        } catch {
          // A failed background refresh should allow the next poll to run.
        } finally {
          running = false;
        }
      })();
    };
    const onVisibility = () => { if (document.visibilityState === "visible") run(true); };
    const onFocus = () => run(true);
    const timer = window.setInterval(() => run(), intervalMs);
    if (refreshOnFocus) {
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("focus", onFocus);
    }
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [intervalMs, refreshOnFocus]);
}

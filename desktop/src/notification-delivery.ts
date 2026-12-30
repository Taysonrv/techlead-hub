import type { Notification } from "electron";

type NativeNotice = Pick<Notification, "once" | "show" | "close">;
type HubWindow = { isVisible(): boolean; isMinimized(): boolean; isFocused(): boolean };

export function hubIsActive(win: HubWindow) {
  return win.isVisible() && !win.isMinimized() && win.isFocused();
}

// Keep the object alive for OS events. A call to show() alone does not confirm delivery.
const pending = new Map<string, Promise<boolean>>();

export function deliverNotice(key: string, create: () => NativeNotice, timeout = 5_000): Promise<boolean> {
  const previous = pending.get(key);
  if (previous) return previous;
  let finish!: (shown: boolean) => void;
  const result = new Promise<boolean>(resolve => { finish = resolve; });
  pending.set(key, result);
  try {
    const notice = create();
    let confirmed = false;
    const release = () => {
      clearTimeout(timer);
      if (pending.get(key) === result) pending.delete(key);
      finish(false);
    };
    const close = () => {
      release();
      try { notice.close(); } catch { /* already closed by the OS */ }
    };
    let timer = setTimeout(close, timeout);
    const confirm = () => {
      if (confirmed || pending.get(key) !== result) return;
      confirmed = true;
      clearTimeout(timer);
      timer = setTimeout(close, 8_000);
      finish(true);
    };
    notice.once("show", confirm);
    notice.once("click", confirm);
    notice.once("failed", release);
    notice.once("close", release);
    try { notice.show(); } catch { release(); }
  } catch {
    pending.delete(key);
    finish(false);
  }
  return result;
}

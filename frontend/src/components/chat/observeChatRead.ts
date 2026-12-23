export function observeChatRead(element: HTMLElement, confirmRead: () => Promise<void>) {
  let active = true;
  let visible = false;
  let pending = false;
  let timer: number | undefined;
  const submit = () => {
    if (!active || pending || !visible || document.visibilityState !== "visible" || !document.hasFocus()) return;
    pending = true;
    void confirmRead().catch(() => {
      if (!active) return;
      timer = window.setTimeout(() => { pending = false; submit(); }, 8_000);
    });
  };
  const observer = new IntersectionObserver(entries => {
    visible = Boolean(entries.at(-1)?.isIntersecting);
    submit();
  });
  observer.observe(element);
  document.addEventListener("visibilitychange", submit);
  window.addEventListener("focus", submit);
  return () => {
    active = false;
    window.clearTimeout(timer);
    observer.disconnect();
    document.removeEventListener("visibilitychange", submit);
    window.removeEventListener("focus", submit);
  };
}

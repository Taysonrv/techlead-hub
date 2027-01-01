import { useEffect, useRef } from "react";

// Um único balão por painel, inclusive para linhas virtualizadas. A cor não depende do tema do Windows.
export function HoverHint() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hint = ref.current!;
    const root = hint.parentElement!;
    let timer: number | undefined;
    function hide() {
      window.clearTimeout(timer);
      hint.hidden = true;
    }
    function show(event: PointerEvent) {
      hide();
      if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
      const target = event.target.closest<HTMLElement>("[data-hint]");
      const text = target?.dataset.hint;
      if (
        !target ||
        !text ||
        (target.tagName === "TD" && target.textContent === text && target.scrollWidth <= target.clientWidth)
      )
        return;
      const { clientX: x, clientY: y } = event;
      timer = window.setTimeout(() => {
        if (!target.isConnected || !target.matches(":hover")) return;
        hint.textContent = text;
        hint.hidden = false;
        hint.style.left = Math.max(8, Math.min(x + 12, window.innerWidth - hint.offsetWidth - 10)) + "px";
        hint.style.top =
          (y + hint.offsetHeight + 25 < window.innerHeight ? y + 16 : Math.max(8, y - hint.offsetHeight - 12)) +
          "px";
      }, 300);
    }
    root.addEventListener("pointerover", show);
    root.addEventListener("pointerout", hide);
    root.addEventListener("pointerdown", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      hide();
      root.removeEventListener("pointerover", show);
      root.removeEventListener("pointerout", hide);
      root.removeEventListener("pointerdown", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);
  return <div hidden aria-hidden className="si-hint" ref={ref} />;
}

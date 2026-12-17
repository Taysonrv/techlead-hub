import { FullscreenExitRounded, FullscreenRounded } from "@mui/icons-material";
import { useEffect, useState } from "react";
import { TopBarActionButton } from "./TopBarActionButton";

export function DesktopFullscreenButton({ login = false }: { login?: boolean }) {
  const fullscreen = window.techLeadHub?.fullscreen;
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    let waiting = true;
    const unsubscribe = fullscreen.onChange(value => {
      waiting = false;
      setActive(value);
    });
    void fullscreen.get().then(value => {
      if (waiting) setActive(value);
    }).catch(() => undefined);
    return () => {
      waiting = false;
      unsubscribe();
    };
  }, [fullscreen]);

  if (!fullscreen) return null;
  const label = active ? "Sair da tela cheia" : "Tela cheia";
  return (
    <TopBarActionButton
      active={active}
      title={active ? "Sair da tela cheia (Esc ou F11)" : "Tela cheia (F11)"}
      aria-label={label}
      aria-keyshortcuts={active ? "Escape F11" : "F11"}
      onClick={() => { void fullscreen.toggle().catch(() => undefined); }}
      sx={login ? { position: "absolute", top: 10, right: 10, width: 36, height: 36, zIndex: 2 } : undefined}
    >
      {active ? <FullscreenExitRounded /> : <FullscreenRounded />}
    </TopBarActionButton>
  );
}

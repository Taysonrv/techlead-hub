import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Box, Fab, Menu, MenuItem, Typography } from "@mui/material";
import { HistoryRounded, KeyboardArrowUpRounded } from "@mui/icons-material";
import { useAuth } from "../context/AuthContext";
import { recents } from "../utils/workspaceTools";
import { canAccessRoutine } from "../utils/routineAccess";
import { api } from "../services/api";
import { TopBarActionButton } from "./TopBarActionButton";

export function WorkspaceShortcuts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [showTop, setShowTop] = useState(false);
  const items = anchor ? recents(user?.id) : [];
  useEffect(() => {
    const update = () => setShowTop(Math.max(window.scrollY, document.querySelector("main")?.scrollTop ?? 0) > 500);
    update();
    window.addEventListener("scroll", update, true);
    return () => window.removeEventListener("scroll", update, true);
  }, []);
  return <>
    <TopBarActionButton title="Acessos recentes" aria-label="Acessos recentes" onClick={e => setAnchor(e.currentTarget)}>
      <HistoryRounded />
    </TopBarActionButton>
    <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
      {!items.length && <MenuItem disabled>Nenhum acesso recente nesta sessão</MenuItem>}
      {items.map(item => <MenuItem key={item.path} onClick={() => { setAnchor(null); navigate(item.path); }}>{item.label}</MenuItem>)}
    </Menu>
    {showTop && <Fab size="small" aria-label="Voltar ao topo" color="primary" sx={{ position: "fixed", bottom: 84, right: 22 }}
      onClick={() => { window.scrollTo(0, 0); document.querySelector("main")?.scrollTo(0, 0); }}><KeyboardArrowUpRounded /></Fab>}
  </>;
}

type Sources = { stale?: { movidesk: boolean; azure: boolean }; movidesk: string | null; azure: string | null };
export function SyncStatus() {
  const { user } = useAuth();
  const allowed = !!user && canAccessRoutine(user, "dashboard");
  const [sources, setSources] = useState<Sources>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const reload = async () => {
      try {
        const result = await api.get<Sources>("/dashboard/source-freshness", { signal: controller.signal });
        if (!controller.signal.aborted) { setSources(result.data); setFailed(false); }
      } catch { if (!controller.signal.aborted) setFailed(true); }
    };
    void reload();
    const timer = window.setInterval(reload, 300000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [allowed]);
  if (!allowed) return null;
  if (failed) return <Typography variant="caption" color="warning.main">Sincronização não confirmada</Typography>;
  if (!sources) return null;
  const format = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "sem registro";
  const stale = [sources.stale?.movidesk && "Movidesk", sources.stale?.azure && "Azure"].filter(Boolean);
  const text = `Última sincronização concluída · Movidesk ${format(sources.movidesk)} · Azure ${format(sources.azure)}`;
  return <Box sx={{ mt: .65 }}>
    {stale.length ? <Alert severity="warning" sx={{ py: 0 }}>{text}. Verifique a sincronização de {stale.join(" e ")}.</Alert>
      : <Typography variant="caption" color="text.secondary">{text}</Typography>}
  </Box>;
}

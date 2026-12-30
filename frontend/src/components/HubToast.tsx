import { Box, ButtonBase, IconButton, Paper, Portal, Snackbar, Tooltip, Typography, useMediaQuery, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { CloseRounded, ReplyRounded } from "@mui/icons-material";
import { noticeAppearance } from "../utils/noticeAppearance";
import type { NoticeKind } from "../utils/notificationStyle";

type Props = {
  message: string; title?: string; kind?: NoticeKind; onClose: () => void;
  onOpen?: () => void; onReply?: () => void; duration?: number;
};

export function HubToast({ message, title, kind, onClose, onOpen, onReply, duration = 5000 }: Props) {
  const theme = useTheme();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const feedback = kind ?? (/^(não |erro|falha)/i.test(message) ? "ERROR" : "SUCCESS");
  const { color, label, Icon, urgent } = noticeAppearance(feedback, title ?? "", theme.palette.mode === "dark");
  const heading = title || (urgent ? "Ação não realizada" : "Operação realizada");
  if (!message && !title) return null;
  return <Portal container={() => document.getElementById("hub-notices")!}>
    <Snackbar key={(title ?? "") + message} open autoHideDuration={duration} transitionDuration={reduced ? 0 : 180}
      onClose={(_, reason) => { if (reason !== "clickaway") onClose(); }}
      sx={{ position: "static", transform: "none", pointerEvents: "auto", width: "100%" }}>
      <Paper elevation={0} role={urgent ? "alert" : "status"} aria-atomic="true" sx={{
        width: "100%", height: 116, boxSizing: "border-box", position: "relative", overflow: "hidden",
        display: "grid", gridTemplateColumns: "36px minmax(0, 1fr) 28px", gap: 1.25, p: "13px 10px 12px 15px",
        backgroundColor: "background.paper", backgroundImage: `linear-gradient(108deg, ${alpha(color, .09)}, transparent 72%)`,
        borderRadius: "14px", border: "1px solid", borderColor: alpha(color, .32), borderLeft: `4px solid ${color}`,
        boxShadow: "0 10px 32px rgba(6, 20, 38, .18)",
      }}>
        <Box sx={{ width: 36, height: 36, display: "grid", placeItems: "center", color, bgcolor: alpha(color, .12), borderRadius: "11px" }}>
          <Icon sx={{ fontSize: 21 }} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 11, fontWeight: 800, color, textTransform: "uppercase", letterSpacing: ".06em", lineHeight: "16px" }}>{title ? label : "Hub SIMER"}</Typography>
          <Typography noWrap title={heading} sx={{ fontSize: 14, fontWeight: 750, lineHeight: "21px", mt: .35 }}>{heading}</Typography>
          <Typography title={message} sx={{ mt: .35, color: "text.secondary", fontSize: 13, lineHeight: "19px",
            overflow: "hidden", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{message}</Typography>
        </Box>
        {onOpen && <ButtonBase onClick={onOpen} aria-label={`Abrir ${heading}`} title={heading + "\n" + message}
          sx={{ position: "absolute", inset: 0, "&:hover": { bgcolor: alpha(color, .05) }, "&:focus-visible": { outline: `2px solid ${color}`, outlineOffset: -4 } }} />}
        <Box sx={{ display: "flex", flexDirection: "column", justifyContent: "space-between", pointerEvents: "none",
          "& .MuiIconButton-root": { pointerEvents: "auto", width: 28, height: 28 } }}>
          <IconButton size="small" aria-label="Fechar notificação" onClick={onClose}><CloseRounded fontSize="small" /></IconButton>
          {onReply && <Tooltip title="Responder"><IconButton size="small" aria-label="Responder" sx={{ color }} onClick={onReply}><ReplyRounded fontSize="small" /></IconButton></Tooltip>}
        </Box>
      </Paper>
    </Snackbar>
  </Portal>;
}

import { ArchiveOutlined } from "@mui/icons-material";
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import type { Channel } from "./chatTypes";

export function ArchiveConversationDialog({ channel, busy, error, onCancel, onConfirm }: {
  channel: Channel | null; busy: boolean; error: string; onCancel: () => void; onConfirm: () => void;
}) {
  const label = channel?.type === "DIRECT" ? "conversa privada" : channel?.type === "CONTEXT" ? "sala de incidente" : "canal da equipe";
  return <Dialog open={Boolean(channel)} onClose={busy ? undefined : onCancel} fullWidth maxWidth="xs"
    aria-labelledby="chat-archive-title" aria-describedby="chat-archive-description"
    slotProps={{ paper: { sx: { m: 2, width: "calc(100% - 32px)", maxWidth: 440 } } }}>
    <DialogTitle id="chat-archive-title" sx={{ display: "flex", gap: 1, alignItems: "center" }}>
      <ArchiveOutlined color="action" />Arquivar {label}?
    </DialogTitle>
    <DialogContent>
      <Box sx={{ borderLeft: 3, borderColor: "divider", pl: 1.25, mb: 1.5, overflowWrap: "anywhere" }}>
        <Typography sx={{ fontWeight: 700 }}>{channel?.name}</Typography>
        {channel?.contextId && <Typography variant="caption" color="text.secondary">
          {channel.contextType === "TICKET" ? "Atendimento" : "Tarefa"} #{channel.contextId}
        </Typography>}
      </Box>
      <Typography id="chat-archive-description" variant="body2" color="text.secondary">
        A conversa sairá da lista de todos os participantes. O histórico de mensagens será preservado.
      </Typography>
      {error && <Alert severity="error" sx={{ mt: 1.5 }}>{error}</Alert>}
    </DialogContent>
    <DialogActions sx={{ px: 2.5, pb: 2 }}>
      <Button autoFocus disabled={busy} onClick={onCancel}>Cancelar</Button>
      <Button color="warning" variant="contained" disabled={busy} onClick={onConfirm}
        startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <ArchiveOutlined />}>
        {busy ? "Arquivando…" : "Arquivar"}
      </Button>
    </DialogActions>
  </Dialog>;
}

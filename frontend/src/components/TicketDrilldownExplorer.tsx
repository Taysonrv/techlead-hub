import { useMemo, useState, type ReactNode } from "react";
import { Alert, Box, Button, Card, CardContent, Chip, InputAdornment, Snackbar, Stack, TextField, Typography } from "@mui/material";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import ContentCopyOutlined from "@mui/icons-material/ContentCopyOutlined";
import OpenInNewOutlined from "@mui/icons-material/OpenInNewOutlined";
import { portfolioPath, type Portfolio } from "../utils/portfolio";
import { Link } from "react-router-dom";
import { isOperationallyOpen } from "../utils/operationalMetrics";

import { drilldownRows, type TicketDrilldownFilters, type TicketRow } from "../utils/drilldownRows";
export type { TicketDrilldownFilters } from "../utils/drilldownRows";

type Props<T extends TicketRow> = {
  tickets: T[];
  taskMode?: boolean;
  matches?: (ticket:T, term:string)=>boolean;
  rowAction?: (ticket:T)=>ReactNode;
  clickableRows?: boolean;
  portfolio?: Portfolio;
  onSelect?: (ticket: T) => void;
  onOpen?: (ticket: T) => void;
  onCopy?: (ticket: T) => void;
  isOpen?: (ticket: T) => boolean;
  extra?: (ticket: T) => ReactNode;
  actions?: (filtered: T[]) => ReactNode;
  filters?: { value: TicketDrilldownFilters; onChange: (value: TicketDrilldownFilters) => void };
  emptyLabel?: string;
  initialVisible?: number;
};

const choices = [
  { key: "all", label: "Todos" },
  { key: "open", label: "Em aberto" },
  { key: "closed", label: "Demais" },
] as const;

export function TicketDrilldownExplorer<T extends TicketRow>({
  tickets, taskMode, matches, rowAction, clickableRows, portfolio = "production", onSelect, onOpen, onCopy, isOpen = isOperationallyOpen, extra, actions, filters,
  emptyLabel = "Nenhum atendimento encontrado.", initialVisible = Number.POSITIVE_INFINITY,
}: Props<T>) {
  const [visibleLimit, setVisibleLimit] = useState(initialVisible);
  const [localFilters, setLocalFilters] = useState<TicketDrilldownFilters>({ query: "", status: "all" });
  const [copyNotice, setCopyNotice] = useState<{ message: string; error?: boolean } | null>(null);
  const current = filters?.value ?? localFilters;
  const { query } = current;
  const showStatus = isOpen !== isOperationallyOpen || tickets.some(ticket => ticket.baseStatus !== undefined);
  const status = showStatus ? current.status : "all";
  const changeFilters = filters?.onChange ?? setLocalFilters;
  const open = useMemo(() => tickets.filter(isOpen).length, [tickets, isOpen]);
  const visible = useMemo(() => drilldownRows(tickets, {query,status}, isOpen, matches),
    [tickets, isOpen, query, status, matches]);

  async function copyNumber(ticket: T) {
    if (onCopy) {
      onCopy(ticket);
      return;
    }
    try {
      await navigator.clipboard.writeText(String(ticket.movideskId));
      setCopyNotice({ message: `Número ${ticket.movideskId} copiado.` });
    } catch {
      setCopyNotice({ message: "Não foi possível copiar o número do ticket.", error: true });
    }
  }

  return <Stack spacing={1.75} sx={{ minWidth: 0 }}>
    <Box sx={{ display: "grid", gridTemplateColumns: showStatus ? "repeat(3,minmax(0,1fr))" : "max-content", gap: .75 }}>
      {[
        { label: "Total", value: tickets.length, color: "primary.main" },
        { label: taskMode ? "Ativas" : "Em aberto", value: open, color: "warning.main" },
        { label: "Demais", value: tickets.length - open, color: "success.main" },
      ].slice(0, showStatus ? 3 : 1).map(metric => <Box key={metric.label} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, p: { xs: 1, sm: 1.5 }, minWidth: 0 }}>
        <Typography variant="caption" color="text.secondary">{metric.label}</Typography>
        <Typography variant="h5" sx={{ fontWeight: 850, color: metric.color }}>{metric.value.toLocaleString("pt-BR")}</Typography>
      </Box>)}
    </Box>
    <TextField size="small" fullWidth placeholder={taskMode ? "Pesquisar tarefa, título, responsável, versão…" : "Pesquisar ticket, assunto, responsável, cliente…"}
      value={query} onChange={event => changeFilters({ ...current, query: event.target.value })}
      slotProps={{
        htmlInput: { "aria-label": taskMode ? "Pesquisar tarefas" : "Pesquisar atendimentos" },
        input: { startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment> },
      }} />
    <Stack direction="row" spacing={.75} useFlexGap sx={{ flexWrap: "wrap", alignItems: "center" }}>
      {showStatus && choices.map(option => <Chip key={option.key} clickable size="small" label={taskMode && option.key==="open"?"Ativas":taskMode && option.key==="all"?"Todas":option.label} aria-pressed={status === option.key}
        color={status === option.key ? "primary" : "default"} variant={status === option.key ? "filled" : "outlined"}
        onClick={() => changeFilters({ ...current, status: option.key })} />)}
      <Typography variant="caption" color="text.secondary" sx={{ ml: "auto" }}>{visible.length} de {tickets.length}</Typography>
    </Stack>
    {actions?.(visible)}
    {!visible.length && <Alert severity="info">{emptyLabel}</Alert>}
    {visible.length > 0 && <Stack spacing={1}>{visible.slice(0, visibleLimit).map((ticket, index) => {
      const id = ticket.movideskId == null ? null : encodeURIComponent(String(ticket.movideskId));
      return <Card key={String(ticket.id ?? ticket.movideskId ?? index)} variant="outlined" onClick={clickableRows ? event=>{
        if (!(event.target as Element).closest("button,a,[role=button]")) onSelect?.(ticket);
      } : undefined} sx={{ borderRadius: 2.5, minWidth: 0, overflowWrap:"anywhere",
        ...(clickableRows ? {cursor:"pointer","&:hover":{borderColor:"primary.main"}} : {}) }}>
        <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
          <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 850 }}>#{ticket.movideskId ?? ticket.id ?? "—"}</Typography>
            <Chip size="small" variant="outlined" color={isOpen(ticket) ? "warning" : showStatus && !clickableRows ? "success" : "default"}
              label={ticket.status || ticket.baseStatus || "Sem status"} />
          </Stack>
          <Typography variant="body2" sx={{ fontWeight: 750, mt: .75 }}>{ticket.subject || "Sem assunto"}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: .5 }}>
            {ticket.client || "Cliente não informado"}{ticket.owner !== undefined ? " · " + (ticket.owner || "Sem responsável") : ""}
          </Typography>
          <Stack direction="row" spacing={.6} useFlexGap sx={{
            flexWrap: "wrap", mt: .85,
            "& > .MuiChip-root": { maxWidth: "100%", height: "auto", minHeight: 24 },
            "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere", py: .25 },
          }}>
            {ticket.category && <Chip size="small" label={ticket.category} />}
            {ticket.urgency && <Chip size="small" variant="outlined" label={ticket.urgency} />}
            {ticket.service && <Chip size="small" variant="outlined" label={ticket.service} />}
          </Stack>
          {extra?.(ticket)}
          <Stack direction="row" spacing={.75} useFlexGap sx={{ flexWrap: "wrap", mt: 1.25 }}>
            {onSelect ? <Button size="small" variant="contained" onClick={() => onSelect(ticket)}>Ver detalhes</Button>
              : id && <Button size="small" variant="contained" component={Link} to={portfolioPath(`/operacao/tickets?movidesk=${id}`, portfolio)}>Ver detalhes</Button>}
            {taskMode ? null : onOpen ? <Button size="small" variant="outlined" endIcon={<OpenInNewOutlined fontSize="small" />}
              onClick={() => onOpen(ticket)}>Abrir atendimento</Button>
              : id && <Button size="small" variant="outlined" endIcon={<OpenInNewOutlined fontSize="small" />}
                component="a" href={`https://suporte.aliare.co/Ticket/Edit/${id}`} target="_blank" rel="noopener noreferrer">Abrir atendimento</Button>}
            <Button size="small" startIcon={<ContentCopyOutlined fontSize="small" />} disabled={!id}
              onClick={() => void copyNumber(ticket)}>Copiar número</Button>
            {rowAction?.(ticket)}
          </Stack>
        </CardContent>
      </Card>;
    })}</Stack>}
    {visible.length > visibleLimit && <Button size="small" variant="outlined" onClick={() => setVisibleLimit(count => count + Math.max(1, initialVisible))}>
      Mostrar mais {taskMode ? "tarefas" : "atendimentos"} ({visible.length - visibleLimit} restantes)
    </Button>}
    {copyNotice && <Snackbar open autoHideDuration={3000} onClose={() => setCopyNotice(null)}>
      <Alert severity={copyNotice.error ? "error" : "success"} onClose={() => setCopyNotice(null)}>{copyNotice.message}</Alert>
    </Snackbar>}
  </Stack>;
}

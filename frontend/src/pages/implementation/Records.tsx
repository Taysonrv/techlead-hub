import { useState, type ReactNode } from "react";
import { Box, Button, Chip, Divider, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { DetailDrawer } from "../../components/DetailDrawer";
import { formatDate, short, type Member, type Task, type Ticket } from "./portfolio";

export function GridTable({ labels, rows }: {labels: string[]; rows: {id: string | number; cells: ReactNode[]}[]}) {
  const [size, setSize] = useState(25);
  if (!rows.length) return <Typography sx={{ py: 3 }} color="text.secondary">Nenhum registro para os filtros selecionados.</Typography>;
  return <>
    <TableContainer component={Paper} variant="outlined" sx={{ width: "100%", overflowX: "auto" }}>
      <Table size="small" sx={{ tableLayout: "auto", "& th, & td": { whiteSpace: "nowrap", px: 1.6, py: 1.25, wordBreak: "normal" },
        "& th": { bgcolor: "action.hover", color: "text.secondary", fontSize: 12, fontWeight: 750 } }}>
        <TableHead><TableRow>{labels.map(l => <TableCell key={l}>{l}</TableCell>)}</TableRow></TableHead>
        <TableBody>{rows.slice(0, size).map(r => <TableRow hover key={r.id}>
          {r.cells.map((cell, i) => <TableCell key={labels[i]}>{cell ?? "—"}</TableCell>)}
        </TableRow>)}</TableBody>
      </Table>
    </TableContainer>
    {rows.length > size && <Button onClick={() => setSize(n => n + 50)}>Mostrar mais · {size} de {rows.length}</Button>}
  </>;
}
export function TitleCell({ record, select }: {record: Task | Ticket; select: (r: Task | Ticket) => void}) {
  return <Stack sx={{ minWidth: 215, maxWidth: 460 }}>
    <Button size="small" sx={{ px: 0, py: 0, justifyContent: "start", textAlign: "left", textTransform: "none" }} onClick={() => select(record)}>
      #{record.id} · {short(record.client)}
    </Button>
    <Typography variant="body2" sx={{ whiteSpace: "normal", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
      {"subject" in record ? record.subject : record.title}
    </Typography>
  </Stack>;
}
export function RecordDrawer({ record, tickets, tasks, users, select }: {
  record: Task | Ticket; tickets: Ticket[]; tasks: Task[]; users: Member[]; select: (r: Task | Ticket | null) => void;
}) {
  const ticket = "subject" in record;
  const others = ticket ? [] : tickets.filter(t => record.linked.includes(t.id));
  const fields = ticket ? [
    ...(record.sourceClient ? [["Organização no Movidesk", record.sourceClient], ["Vínculo com o projeto", "Palavra identificada no título"]] : []),
    ...(record.adjustment ? [["Natureza", record.adjustment]] : []),
    ["Situação", record.status], ["Equipe atual", record.squad], ["Urgência", record.urgency], ["Categoria", record.category],
    ["Prazo de solução", record.due && new Date(record.due).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })],
    ["Solução", formatDate(record.completed)], ["SLA", record.paused ? "Pausado" : record.sla === "within" ? "No prazo" : record.sla === "outside" ? "Fora do prazo" : "Sem medição"],
    ["Participação", users.filter(u => record.participants.includes(u.id)).map(u => u.name).join(", ")],
    ["Dados a completar", record.missing.join(", ")],
  ] : [["Tipo", record.type], ["Situação", record.state], ["Versão", record.version]];
  return <DetailDrawer open compact onClose={() => select(null)}
    eyebrow={`${ticket ? "Ticket" : "Task"} #${record.id}`}
    title={ticket ? record.subject : record.title} subtitle={record.client}>
    <Stack spacing={2} sx={{ overflowWrap: "anywhere" }}>
      {[["Abertura", formatDate(record.created)], ["Responsável", record.owner], ...fields].map(([key, value]) => <Box key={key}>
        <Typography variant="caption" color="text.secondary">{key}</Typography>
        <Typography variant="body2">{value || "—"}</Typography>
      </Box>)}
      <Divider />
      {ticket ? <>
        <Typography variant="subtitle2">Tarefas vinculadas · {record.taskLinks.length}</Typography>
        {!record.taskLinks.length && <Typography variant="body2">Sem tarefa vinculada.</Typography>}
        {record.taskLinks.map(link => {
          const task = record.tasks.includes(link.id) && tasks.find(item => item.id === link.id);
          return <Paper variant="outlined" key={link.id} sx={{ p: 1.5 }}>
            <Stack spacing={0.5}>
              <Typography variant="caption" color="text.secondary">{link.source} · {link.type || "Tipo não informado"}</Typography>
              {task ? <Button sx={{ justifyContent: "start", textAlign: "left", px: 0 }} onClick={() => select(task)}>
                #{link.id} · {task.title}
              </Button> : <Typography sx={{ fontWeight: 700 }}>#{link.id}</Typography>}
              <Typography variant="body2" color={link.blocked ? "error.main" : "text.primary"}>{link.state || "Sem status informado"}{link.blocked && " · Bloqueada"}</Typography>
              {link.owner && <Typography variant="body2">Responsável · {link.owner}</Typography>}
              <Typography variant="body2">Versão entregue · {link.version || "Não informada"}</Typography>
              {link.changed && <Typography variant="caption">Alteração no Azure · {formatDate(link.changed)}</Typography>}
              {link.source === "Movidesk" && <Typography variant="caption" color="text.secondary">Sem correspondência do Azure disponível nesta carteira.</Typography>}
            </Stack>
          </Paper>;
        })}
      </> : <>
        <Typography variant="subtitle2">Atendimentos vinculados</Typography>
        {others.map(row => <Button key={row.id} sx={{ justifyContent: "start", textAlign: "left" }} onClick={() => select(row)}>
          #{row.id} · {row.subject}
        </Button>)}
        {!others.length && <Typography variant="body2">Sem vínculos disponíveis.</Typography>}
      </>}
    </Stack>
  </DetailDrawer>;
}

export function TaskProgress({ ticket, select }: { ticket: Ticket; select: (r: Ticket) => void }) {
  const link = ticket.taskLinks.find(l => l.blocked) ?? ticket.taskLinks.find(l => l.active) ?? ticket.taskLinks[0];
  if (!link) return <Typography variant="body2" color="text.secondary">Sem tarefa</Typography>;
  return <Stack sx={{ alignItems: "start" }} spacing={0.25}>
    <Chip size="small" variant="outlined" onClick={() => select(ticket)}
      color={link.blocked ? "error" : link.done ? "success" : link.active ? "primary" : "default"}
      label={`#${link.id} · ${link.blocked ? "Bloqueada" : link.state || "Sem status"}${ticket.taskLinks.length > 1 ? " +" + (ticket.taskLinks.length - 1) : ""}`} />
    <Typography variant="caption" color="text.secondary">{[link.source, link.blocked && link.state, link.version].filter(Boolean).join(" · ")}</Typography>
  </Stack>;
}

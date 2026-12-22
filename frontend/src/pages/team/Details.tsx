import { useState } from "react";
import { Button, Stack, Typography } from "@mui/material";
import { ArrowBackRounded } from "@mui/icons-material";
import { Link } from "react-router-dom";
import { DetailDrawer } from "../../components/DetailDrawer";
import { TicketDrilldownExplorer } from "../../components/TicketDrilldownExplorer";
import { ExportTicketsButton } from "../../components/ExportTicketsButton";
import { portfolioPath, type Portfolio } from "../../utils/portfolio";
import type { Ticket } from "./shared";

const stamp = (raw?: string | null) => raw && Number.isFinite(Date.parse(raw))
  ? new Date(raw).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;

export type Detail = { title: string; tickets: Ticket[] };
export function Details({ detail, portfolio, context, close }: {
  detail: Detail; portfolio: Portfolio; context: string; close: () => void;
}) {
  const [ticket, select] = useState<Ticket | null>(null);
  const task = ticket?.azureWorkItem;
  const taskId = task?.id ?? ticket?.taskNumber;
  const fields = ticket ? [
    ["Cliente", ticket.client], ["Responsável", ticket.owner], ["Status", ticket.status],
    ["Urgência", ticket.urgency], ["Categoria", ticket.category], ["Serviço", ticket.serviceSecondLevel || ticket.service],
    ["Abertura", stamp(ticket.createdDate)], ["Primeira resposta", stamp(ticket.firstResponseDate)],
    ["Prazo de resposta", stamp(ticket.firstResponseDueDate)], ["Prazo de solução", stamp(ticket.dueDate)],
    ["Resolução", stamp(ticket.resolvedDate)], ["Fechamento", stamp(ticket.closedDate)],
    ["Tarefa", taskId && "#" + taskId + " · " + (task?.state || ticket.taskStatus || "Sem status")],
    ["Versão entregue", task?.deliveredVersion || ticket.deliveredVersion],
  ] : [];
  return <DetailDrawer open onClose={close} eyebrow="Resultados da Equipe"
    title={ticket ? "#" + ticket.movideskId + " · " + ticket.subject : detail.title} subtitle={context}
    actions={ticket && <Button startIcon={<ArrowBackRounded />} onClick={() => select(null)}>Voltar à lista</Button>}>
    {ticket && <Stack spacing={1.4}>
      {fields.map(([label, value]) => value && <Stack key={label} direction="row"
        sx={{ justifyContent: "space-between", gap: 2, borderBottom: 1, borderColor: "divider", pb: 1 }}>
        <Typography color="text.secondary">{label}</Typography>
        <Typography sx={{ textAlign: "right", fontWeight: 700, overflowWrap: "anywhere" }}>{value}</Typography>
      </Stack>)}
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
        <Button variant="contained" component={Link} to={portfolioPath("/operacao/tickets?movidesk=" + ticket.movideskId, portfolio)}>Ir para Tickets</Button>
        <Button component="a" target="_blank" rel="noopener noreferrer" href={"https://suporte.aliare.co/Ticket/Edit/" + ticket.movideskId}>Abrir no Movidesk</Button>
      </Stack>
    </Stack>}
    <div hidden={!!ticket}>
      <TicketDrilldownExplorer portfolio={portfolio} tickets={detail.tickets} clickableRows onSelect={select} initialVisible={30}
        actions={filtered => <ExportTicketsButton title={detail.title} tickets={filtered.map(t => ({
          ...t, id: t.azureWorkItem?.id ?? null, taskNumber: t.azureWorkItem?.id ?? t.taskNumber,
          taskStatus: t.azureWorkItem?.state ?? t.taskStatus, deliveredVersion: t.azureWorkItem?.deliveredVersion ?? t.deliveredVersion,
        }))} />} />
    </div>
  </DetailDrawer>;
}

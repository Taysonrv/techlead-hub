import { Box, Button, ButtonBase, Chip, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tooltip } from "@mui/material";
import OpenInNewOutlined from "@mui/icons-material/OpenInNewOutlined";
import "./CorrectionTaskTable.css";

export type CorrectionTableRow = {
  id: number;
  title: string;
  client: string | null;
  createdBy: string | null;
  createdAt: string | null;
  status: string;
  lastStateChangedAt: string | null;
  urgency: string | null;
  prioritized: boolean | null;
  assignedTo: string | null;
  assignedToSource?: "local-sync" | "azure-current" | "unavailable";
  terminalAt: string | null;
  remoteUrl: string | null;
};

const headers = [
  ["ID", 9], ["Título e cliente", 23], ["Criado por", 10], ["Responsável", 10],
  ["Status", 13], ["Urgência", 10], ["Criação", 8], ["Última mudança", 8], ["Encerramento", 9],
] as const;
const sourceLabels = {
  "azure-current": "Consultado no Azure atual",
  "local-sync": "Última sincronização local do Azure",
  unavailable: "Responsável atual não recuperado",
};
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const hourFormat = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: "America/Sao_Paulo" });

function TaskDate({ value }: { value: string | null }) {
  const date = Date.parse(value ?? "");
  if (!Number.isFinite(date)) return <>—</>;
  return <time dateTime={value ?? undefined}>
    {dateFormat.format(date)} <Box component="span" sx={{ display: "block", color: "text.secondary", fontSize: ".76rem" }}>{hourFormat.format(date)}</Box>
  </time>;
}

type Props = {
  rows: CorrectionTableRow[];
  onInspect: (id: number) => void;
  onOpen: (id: number) => void;
};

export function CorrectionTaskTable({ rows, onInspect, onOpen }: Props) {
  return (
    <TableContainer className="correction-tasks" sx={{ mt: 1.25, maxHeight: "min(64vh, 620px)", overflow: "auto" }}>
      <Table size="small" stickyHeader aria-label="Tasks do recorte">
        <colgroup>
          {headers.map(([title, width]) => <col key={title} style={{ width: width + "%" }} />)}
        </colgroup>
        <TableHead>
          <TableRow>
            {headers.map(([title]) => <TableCell key={title} scope="col"
              title={title === "Encerramento" ? "Conclusão ou cancelamento" : undefined}>{title}</TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => {
            const source = row.assignedToSource ? sourceLabels[row.assignedToSource] : "";
            const done = row.status === "Concluído";
            const canceled = row.status === "Cancelado";
            const priority = row.prioritized == null ? "Sem informação" : row.prioritized ? "Priorizada" : "Não priorizada";
            return (
              <TableRow hover key={row.id} onClick={() => onInspect(row.id)} sx={{ cursor: "pointer" }}>
                <TableCell component="th" scope="row" className="task-id">
                  <Button size="small" aria-label={`Abrir task ${row.id}${row.remoteUrl ? " no Azure" : ""}`}
                    {...(row.remoteUrl ? { href: row.remoteUrl, target: "_blank", rel: "noreferrer" } : {})}
                    endIcon={row.remoteUrl ? <OpenInNewOutlined /> : undefined}
                    onClick={event => { event.stopPropagation(); if (!row.remoteUrl) onOpen(row.id); }}>
                    {row.id}
                  </Button>
                </TableCell>
                <TableCell className="task-heading">
                  <ButtonBase onClick={e => { e.stopPropagation(); onInspect(row.id); }}
                    title={row.title} sx={{ textAlign: "left", fontWeight: 750, lineHeight: 1.4, maxWidth: "100%" }}>
                    <span className="task-lines">{row.title}</span>
                  </ButtonBase>
                  <Box title={row.client || undefined} sx={{ color: "text.secondary", fontSize: ".78rem", mt: .35 }} className="task-client">
                    {row.client || "Sem cliente"}
                  </Box>
                </TableCell>
                <TableCell data-label="Criado por">
                  <span title={row.createdBy || undefined} className="task-lines">{row.createdBy || "—"}</span>
                </TableCell>
                <TableCell data-label="Responsável">
                  <Tooltip title={[row.assignedTo, source].filter(Boolean).join(" · ")}>
                    <span className="task-lines">{row.assignedTo || "—"}</span>
                  </Tooltip>
                </TableCell>
                <TableCell data-label="Status">
                  <Chip title={row.status} size="small" label={row.status} variant="outlined"
                    color={done ? "success" : canceled ? "default" : "info"} />
                </TableCell>
                <TableCell data-label="Urgência">
                  <Box className="task-lines" sx={{ fontWeight: 650 }}>{row.urgency || "—"}</Box>
                  <Box sx={{ fontSize: ".73rem", color: row.prioritized ? "warning.main" : "text.secondary" }}>{priority}</Box>
                </TableCell>
                <TableCell data-label="Criação"><TaskDate value={row.createdAt} /></TableCell>
                <TableCell data-label="Última mudança"><TaskDate value={row.lastStateChangedAt} /></TableCell>
                <TableCell data-label="Encerramento"><TaskDate value={done || canceled ? row.terminalAt : null} /></TableCell>
              </TableRow>
            );
          })}
          {!rows.length && <TableRow><TableCell colSpan={headers.length} align="center">
            Nenhuma task encontrada. Revise a busca ou os filtros do recorte.
          </TableCell></TableRow>}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

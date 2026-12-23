import { useRef, useState } from "react";
import { Box, TableCell } from "@mui/material";
import { readLocal, writeLocal } from "../utils/workspaceTools";

const headers = ["Ticket", "Assunto / Cliente", "Responsável / Squad", "Status", "Urgência", "Desenvolvimento", "Prazo", "Idade"];
const defaults = [156, 250, 190, 130, 105, 190, 140, 90];

export function TicketColumns({ storageKey }: { storageKey: string }) {
  const [widths, setWidths] = useState(() => readLocal<number[]>(storageKey, defaults));
  const drag = useRef({ x: 0, width: 0 });
  function resize(index: number, value: number) {
    const next = [...widths];
    next[index] = Math.min(720, Math.max(index ? 90 : 156, value));
    setWidths(next);
    writeLocal(storageKey, next);
  }
  return headers.map((title, i) => (
    <TableCell key={title} align={i === 7 ? "right" : "left"} sx={{ width: widths[i], position: "sticky", top: 0, pr: 1.75 }}>
      {title}
      <Box component="button" type="button" aria-label={"Largura de " + title}
        title="Arraste ou use as setas. Clique duas vezes para restaurar."
        sx={{ position: "absolute", inset: "0 0 0 auto", width: 9, cursor: "col-resize", touchAction: "none", border: 0, p: 0, bgcolor: "transparent", borderRight: "1px solid", borderColor: "divider", "&:hover, &:focus-visible": { bgcolor: "primary.main" } }}
        onPointerDown={e => {
          drag.current = { x: e.clientX, width: widths[i] };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(i, drag.current.width + e.clientX - drag.current.x);
        }}
        onDoubleClick={() => resize(i, defaults[i])}
        onKeyDown={e => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault(); resize(i, widths[i] + (e.key === "ArrowLeft" ? -12 : 12));
          }
          if (e.key === "Home") resize(i, defaults[i]);
        }} />
    </TableCell>
  ));
}

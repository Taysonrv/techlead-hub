import type { ReactNode } from "react";
import { Box, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import { analystDisplayNames } from "../config/supportAnalysts";

// The width budget includes cell padding. Multiword headings can wrap at spaces.
const columns = {
  performance: [
    ["Analista e squad", 250], ["Situação", 108], ["Total", 54], ["Abertos", 72],
    ["Críticos", 70], ["Parados", 72], ["Resolvidos", 88], ["Clientes", 70],
    ["Tasks", 54], ["Correções", 84], ["Evoluções", 84], ["Risco Azure", 68], ["Tempo médio", 82],
  ],
  productivity: [
    ["Analista", 248], ["Abertas", 72], ["Correções", 88], ["Evoluções", 88], ["Apoios", 70],
    ["Concluídas com versão", 100], ["Concluídas sem versão", 100], ["Canceladas", 94],
    ["Em andamento", 100], ["Produtividade", 112], ["Tempo médio", 88],
  ],
  hours: [
    ["Analista", 230], ["Dias úteis", 80], ["Horas previstas", 104], ["Horas registradas", 104],
    ["Cobertura", 102], ["Tickets apontados", 102], ["Média h/ticket", 96],
  ],
} as const;

const captions = {
  performance: "Desempenho por analista",
  productivity: "Produtividade de tasks por analista",
  hours: "Horas por analista",
};

export function AnalystTable({ view, children }: { view: keyof typeof columns; children: ReactNode }) {
  const headers = columns[view];
  const minWidth = headers.reduce<number>((sum, [, width]) => sum + width, 0);
  const compactLabels = Object.fromEntries(headers.slice(1).map(([label], i) => [
    `& tbody td:nth-of-type(${i + 2})::before`, { content: JSON.stringify(label) },
  ]));
  return (
    <TableContainer tabIndex={0} role="region" aria-label={captions[view]}
      sx={{ mt: view === "performance" ? 0 : 1.5, containerType: "inline-size" }}>
      <Table stickyHeader size="small" aria-label={captions[view]} sx={{
        tableLayout: "fixed", minWidth: minWidth + "px",
        "& .MuiTableCell-root": {
          px: .75, py: 1, textAlign: "center", whiteSpace: "normal", overflowWrap: "normal",
          wordBreak: "normal", fontVariantNumeric: "tabular-nums",
        },
        "& .MuiTableCell-head": {
          fontSize: ".75rem", lineHeight: 1.3, textTransform: "none", letterSpacing: 0,
          textWrap: "balance", py: 1.25,
        },
        "& .MuiTableCell-body:not(:first-child)": { whiteSpace: "nowrap" },
        "& .MuiTableCell-root:first-child:not([colspan])": { textAlign: "left", pl: 1.75 },
        [`@container (max-width: ${minWidth}px)`]: {
          display: "block", minWidth: 0,
          "& colgroup": { display: "none" },
          "& thead": { position: "absolute", clipPath: "inset(50%)", width: "1px", height: "1px", overflow: "hidden" },
          "& tbody": { display: "block" },
          "& tbody tr": {
            display: "grid", alignItems: "center", py: 1, px: 1,
            gridTemplateColumns: `minmax(190px, 23%) repeat(${(headers.length - 1) / 2}, minmax(0, 1fr))`,
            borderBottom: "1px solid", borderColor: "divider",
          },
          "& tbody tr:last-child": { borderBottom: 0 },
          "& tbody .MuiTableCell-body": { display: "block", py: .5, borderBottom: 0, minWidth: 0, maxWidth: "none" },
          "& tbody th": { gridRow: "span 2" },
          "& tbody td[colspan]": { gridColumn: "1 / -1" },
          "& tbody td:not([colspan])::before": {
            display: "block", color: "text.secondary", fontWeight: 650, lineHeight: 1.3, fontSize: ".74rem",
            whiteSpace: "normal", mb: .25, textWrap: "balance",
          },
          "& tbody td .MuiButton-root": { minHeight: 26 },
          ...compactLabels,
        },
        [`@container (max-width: ${view === "hours" ? 720 : 860}px)`]: {
          "& tbody tr": { gridTemplateColumns: `repeat(${(headers.length - 1) / 2}, minmax(0, 1fr))` },
          "& tbody th": { gridColumn: "1 / -1", gridRow: "auto" },
        },
        "@container (max-width: 645px)": {
          "& tbody tr": { gridTemplateColumns: "repeat(auto-fit, minmax(104px, 1fr))" },
        },
      }}>
        <colgroup>
          {headers.map(([title, width]) => <col key={title} style={{ width: (100 * width / minWidth) + "%" }} />)}
        </colgroup>
        <TableHead><TableRow>
          {headers.map(([title]) => <TableCell key={title} scope="col">{title}</TableCell>)}
        </TableRow></TableHead>
        <TableBody>{children}</TableBody>
      </Table>
    </TableContainer>
  );
}

export function AnalystIdentity({ name, teams, onOpen }: {
  name: string; teams?: string[]; onOpen?: () => void;
}) {
  const label = analystDisplayNames[name.trim().toLocaleUpperCase("pt-BR")] || name;
  const text = <Box component="span" sx={{
    fontWeight: 750, fontSize: ".86rem", lineHeight: 1.4, textAlign: "left",
    whiteSpace: "normal", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
  }}>{label}</Box>;
  return (
    <TableCell component="th" scope="row">
      {onOpen ? <Button size="small" onClick={onOpen} title={name}
        sx={{ p: 0, minWidth: 0, minHeight: 26, maxWidth: "100%", justifyContent: "flex-start", textTransform: "none" }}>
        {text}
      </Button> : <Box title={name}>{text}</Box>}
      {teams && <Box sx={{ color: "text.secondary", fontSize: ".75rem", lineHeight: 1.5, mt: .25 }}>
        {teams.length > 1 ? (
          <Box component="details" sx={{ "& summary": { cursor: "pointer", color: "text.secondary", width: "fit-content" },
            "& summary:hover": { color: "primary.main" }, "& ul": { m: 0, pt: .5, pl: 2 } }}>
            <summary>{teams.length} squads</summary>
            <ul>{teams.map(team => <li key={team}>{team}</li>)}</ul>
          </Box>
        ) : <Box title={teams[0]} sx={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {teams[0] || "Sem squad"}
        </Box>}
      </Box>}
    </TableCell>
  );
}

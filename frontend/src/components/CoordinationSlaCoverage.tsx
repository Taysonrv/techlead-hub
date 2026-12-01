import { useState } from "react";
import { Alert, Button, Drawer, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { DetailPanelHeader, DetailSection } from "./DetailPanel";
import { detailDrawerPaperSx } from "../theme/layoutTokens";
import { formatSlaCompliance, slaComplianceRate } from "../utils/coordinationSlaHealth";

const reasonLabels = {
  noTaskLink: "Sem vínculo de Task identificado",
  taskNotInLocalBase: "Task informada ausente na base local do Azure",
  taskOutsideScope: "Task fora do escopo SIMER",
  ambiguousTaskLink: "Mais de uma Task vinculada como participante",
  missingTaskCreatedAt: "Sem data de abertura da Task",
  missingPriority: "Sem prioridade reconhecida",
  invalidTimeline: "Ordem das datas inválida",
} as const;

type CoverageCase = {
  movideskId: number;
  subject: string;
  client: string | null;
  taskNumber: number | null;
  reason: keyof typeof reasonLabels;
};

export type CoordinationSlaDataQuality = {
  bugsInPeriod: number;
  linked: number;
  coverageThreshold?: number;
  missingAzure: number;
  missingTaskCreatedAt: number;
  missingPriority: number;
  invalidTimeline?: number;
  cases?: CoverageCase[];
};

export function CoordinationSlaCoverage({ data }: { data: CoordinationSlaDataQuality }) {
  const [open, setOpen] = useState(false);
  const percentage = slaComplianceRate(data.linked, data.bugsInPeriod);
  if (percentage === null) return null;
  const threshold = data.coverageThreshold ?? 80;
  const insufficient = percentage < threshold;
  const complete = data.linked === data.bugsInPeriod;
  const cases = data.cases ?? [];
  const byReason = new Map<CoverageCase["reason"], CoverageCase[]>();
  for (const item of cases) {
    const group = byReason.get(item.reason);
    if (group) group.push(item);
    else byReason.set(item.reason, [item]);
  }
  const counts: Array<[string, number]> = data.cases
    ? [...byReason].map(([reason, items]) => [reasonLabels[reason], items.length])
    : [
      ["Sem Task Azure no escopo", data.missingAzure],
      [reasonLabels.missingTaskCreatedAt, data.missingTaskCreatedAt],
      [reasonLabels.missingPriority, data.missingPriority],
      [reasonLabels.invalidTimeline, data.invalidTimeline ?? 0],
    ];
  const reasons = counts.filter(([, count]) => count > 0).map(([label, count]) => `${count} · ${label}`);
  const title = insufficient ? "Cobertura insuficiente" : complete ? "Cobertura completa" : "Cobertura parcial";

  return <>
    <Alert severity={insufficient ? "warning" : complete ? "success" : "info"} variant="outlined"
      sx={{ "& .MuiAlert-message": { width: "100%" } }}>
      <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1, alignItems: { sm: "center" }, justifyContent: "space-between" }}>
        <Stack spacing={.35}>
          <Typography variant="body2" sx={{ fontWeight: 800 }}>
            {title} · {formatSlaCompliance(data.linked, data.bugsInPeriod)}
          </Typography>
          <Typography variant="body2">
            {data.linked} de {data.bugsInPeriod} Bugs do período têm dados suficientes para medir o fluxo Ticket → Task.
            {insufficient && ` O alerta é exibido abaixo de ${threshold}%.`}
          </Typography>
          {reasons.length > 0 && <Typography variant="caption" color="text.secondary">{reasons.join("  |  ")}</Typography>}
        </Stack>
        {cases.length > 0 && <Button size="small" variant="outlined" color="inherit" onClick={() => setOpen(true)}
          sx={{ flexShrink: 0, alignSelf: { xs: "flex-start", sm: "auto" }, textTransform: "none" }}>
          Ver casos sem medição ({cases.length})
        </Button>}
      </Stack>
    </Alert>
    <Drawer anchor="right" open={open} onClose={() => setOpen(false)} slotProps={{ paper: { sx: detailDrawerPaperSx } }}>
      <DetailPanelHeader eyebrow="SLA × OLA" title="Bugs sem medição" identifier={`${cases.length} de ${data.bugsInPeriod} Bugs`} onClose={() => setOpen(false)} />
      <Stack sx={{ px: 1 }}>
        {[...byReason].map(([reason, items]) => <DetailSection key={reason} title={`${reasonLabels[reason]} · ${items.length}`}>
          <Stack spacing={.75}>
            {items.map(item => <Button key={item.movideskId} component={Link} to={`/tickets?movidesk=${item.movideskId}`}
              variant="outlined" sx={{ p: 1, textTransform: "none", textAlign: "left", justifyContent: "flex-start" }}>
              <Stack>
                <Typography variant="body2" sx={{ fontWeight: 750 }}>#{item.movideskId} · {item.subject}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {[item.client, item.taskNumber ? `Task #${item.taskNumber}` : null].filter(Boolean).join(" · ")}
                </Typography>
              </Stack>
            </Button>)}
          </Stack>
        </DetailSection>)}
      </Stack>
    </Drawer>
  </>;
}

import { Box, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useId, useState } from "react";
import { operationalPeriodOptions, useFilters, type PeriodOption } from "../context/FiltersContext";
import { formatCoordinationRange, validOperationalRange, type CoordinationRange } from "../utils/coordinationPeriod";

export function PeriodFilter() {
  const id = useId();
  const { period, setPeriod, startDate, endDate, today } = useFilters();
  const applied = { startDate, endDate };
  const [draft, edit] = useState<{ base: string; dates: CoordinationRange } | null>(null);
  const base = period + startDate + endDate;
  const pending = draft?.base === base ? draft.dates : null;
  const dates = pending ?? applied;
  const update = (next: CoordinationRange) => {
    if (!validOperationalRange(next, today)) {
      edit({ base, dates: next });
      return;
    }
    edit(null);
    setPeriod("custom", next);
  };
  return <Box sx={{ minWidth: 0, width: { xs: "100%", sm: "auto" }, maxWidth: "100%" }}>
    <Stack direction={{ xs: "column", sm: "row" }} useFlexGap
      sx={{ alignItems: { sm: "center" }, flexWrap: "wrap", minWidth: 0, gap: 1 }}>
      <TextField id={id + "-period"} select label="Período" size="small"
        value={period} onChange={event => {
          edit(null);
          setPeriod(event.target.value as PeriodOption, applied);
        }} sx={{ width: { xs: "100%", sm: 184 }, maxWidth: "100%" }}>
        {operationalPeriodOptions.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>
      {period === "custom" && (["startDate", "endDate"] as const).map(field =>
        <TextField key={field} id={id + "-" + field} size="small" type="date"
          label={field === "startDate" ? "Data inicial" : "Data final"} value={dates[field]} error={!!pending}
          onChange={event => update({ ...dates, [field]: event.target.value })}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today, "aria-describedby": pending ? id + "-error" : undefined } }}
          sx={{ minWidth: 0, width: { xs: "100%", sm: 164 }, maxWidth: "100%" }} />)}
    </Stack>
    {pending && <Typography role="alert" id={id + "-error"} color="error" variant="caption">
      Informe datas válidas em ordem, até hoje. Período em uso · {formatCoordinationRange(applied)}
    </Typography>}
  </Box>;
}

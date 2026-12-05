import { MenuItem, Stack, TextField } from "@mui/material";
import { useId } from "react";
import { operationalPeriodOptions, useFilters, type PeriodOption } from "../context/FiltersContext";

export function PeriodFilter() {
  const id = useId();
  const { period, setPeriod, startDate, setStartDate, endDate, setEndDate } = useFilters();

  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap
      sx={{ alignItems: { xs: "stretch", sm: "center" }, flexWrap: "wrap", minWidth: 0 }}>
      <TextField id={`${id}-period`} select label="Período" size="small"
        value={period} onChange={(event) => setPeriod(event.target.value as PeriodOption)}
        sx={{ width: { xs: "100%", sm: 184 } }}>
        {operationalPeriodOptions.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>

      {period === "custom" && (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap
          sx={{ flex: { sm: "0 1 310px" }, minWidth: 0, width: { xs: "100%", sm: "auto" } }}>
          <TextField id={`${id}-start-date`} fullWidth size="small" type="date" label="Data inicial" value={startDate}
            onChange={(event) => setStartDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField id={`${id}-end-date`} fullWidth size="small" type="date" label="Data final" value={endDate}
            onChange={(event) => setEndDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        </Stack>
      )}
    </Stack>
  );
}

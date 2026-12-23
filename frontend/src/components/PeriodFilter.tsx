import { Box, MenuItem, TextField, Typography } from "@mui/material";
import { useId, useState } from "react";
import { operationalPeriodOptions, useFilters, type PeriodOption } from "../context/FiltersContext";
import { formatCoordinationRange, validOperationalRange, type CoordinationRange } from "../utils/coordinationPeriod";

export function PeriodFilter() {
  const id = useId();
  const { period, setPeriod, startDate, endDate, today } = useFilters();
  const [day, setDay] = useState(period === "custom" && startDate === endDate);
  const single = day && period === "custom" && startDate === endDate;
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
  const fields = single ? ["endDate"] as const : ["startDate", "endDate"] as const;
  return <Box className="hub-period" data-mode={single ? "day" : period}>
    <div className="hub-period-fields">
      <TextField id={id + "-period"} select label="Período" size="small"
        value={single ? "day" : period} onChange={event => {
          const next = event.target.value;
          edit(null);
          setDay(next === "day");
          if (next === "day") setPeriod("custom", { startDate: endDate, endDate });
          else setPeriod(next as PeriodOption, applied);
        }}>
        <MenuItem value="day">Dia</MenuItem>
        {operationalPeriodOptions.map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
      </TextField>
      {period === "custom" && fields.map(field =>
        <TextField key={field} id={id + "-" + field} size="small" type="date"
          label={single ? "Data" : field === "startDate" ? "Data inicial" : "Data final"}
          value={dates[field]} error={!!pending}
          onChange={event => {
            const value = event.target.value;
            update(single ? { startDate: value, endDate: value } : { ...dates, [field]: value });
          }}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today, "aria-describedby": pending ? id + "-error" : undefined } }}
        />)}
    </div>
    {pending && <Typography role="alert" id={id + "-error"} color="error" variant="caption">
      {single ? "Escolha uma data até hoje." : "Informe datas válidas em ordem, até hoje."} Período em uso · {formatCoordinationRange(applied)}
    </Typography>}
  </Box>;
}

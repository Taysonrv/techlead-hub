import { Box, Button, MenuItem, Popover, Stack, TextField, Typography } from "@mui/material";
import { CalendarMonthOutlined, ExpandMoreOutlined } from "@mui/icons-material";
import { useId, useState, type ReactNode } from "react";
import {
  coordinationPeriodOptions, coordinationPresetRange, coordinationRangeDays, formatCoordinationRange,
  type CoordinationPreset, type CoordinationRange,
} from "../utils/coordinationPeriod";

export type ClientPeriodSelection = CoordinationRange & { preset: CoordinationPreset };
type Draft = CoordinationRange & { preset: CoordinationPreset | "global" | "day" };

export type ClientPeriods = {
  general: CoordinationRange;
  rangeFor: (key: string) => CoordinationRange;
  control: (key: string, title: string) => ReactNode;
  generalControl: ReactNode;
};

export function ClientPeriodFilter({ title, general, selected, reference, onApply, global = false, minDate, hint }: {
  title: string; general: ClientPeriodSelection; selected?: ClientPeriodSelection; reference: Date;
  onApply: (value?: ClientPeriodSelection) => void; global?: boolean; minDate?: string; hint?: string;
}) {
  const dialogId = useId();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [draft, setDraft] = useState<Draft>(general);
  const today = coordinationPresetRange("month", reference).endDate;
  const range = selected ?? general;
  const dates = formatCoordinationRange(range);
  const beforeMin = !!minDate && draft.startDate < minDate;
  const invalid = beforeMin || !coordinationRangeDays(draft) || draft.endDate > today;

  function changePreset(preset: Draft["preset"]) {
    if (preset === "global") {
      setDraft({ ...general, preset });
    } else if (preset === "day") {
      setDraft(current => ({ preset, startDate: current.endDate, endDate: current.endDate }));
    } else if (preset === "custom") {
      setDraft(current => ({ ...current, preset }));
    } else {
      setDraft({ ...coordinationPresetRange(preset, reference), preset });
    }
  }

  return <Box sx={{ minWidth: 0 }} onClick={event => event.stopPropagation()}>
    <Button type="button" size="small" variant={global || selected ? "outlined" : "text"}
      color={selected && !global ? "info" : "inherit"}
      aria-label={global ? "Alterar período geral de " + title : "Alterar período de " + title}
      aria-description={dates}
      aria-haspopup="dialog" aria-expanded={Boolean(anchor)} aria-controls={anchor ? dialogId : undefined}
      startIcon={<CalendarMonthOutlined />} endIcon={<ExpandMoreOutlined />} className="client-print-hidden"
      onClick={event => {
        const current = global ? general : selected;
        setDraft(current ? { ...current, preset: current.preset === "custom" && current.startDate === current.endDate
          ? "day" : current.preset } : { ...general, preset: "global" });
        setAnchor(event.currentTarget);
      }}
      sx={{
        textTransform: "none", justifyContent: "flex-start", textAlign: "left", lineHeight: 1.25, maxWidth: "100%",
        py: global ? .7 : .4, px: global ? 1.15 : .5, fontSize: global ? ".79rem" : ".72rem",
        "& .MuiButton-startIcon": { mr: .6 }, "& .MuiButton-endIcon": { ml: .4 },
        "& .MuiButton-startIcon > *, & .MuiButton-endIcon > *": { fontSize: 16 },
        ...(global && {
          width: "100%", minHeight: 40, px: 1.5, fontSize: ".88rem", fontWeight: 500,
          borderColor: "divider", borderRadius: "8px", whiteSpace: "nowrap",
          "& .MuiButton-endIcon": { ml: "auto", pl: .5 },
        }),
      }}>
      {global ? (
        <Box component="span" sx={{
          position: "absolute", top: 0, left: 10, transform: "translateY(-50%)",
          px: .5, bgcolor: "var(--hub-surface)", color: "text.secondary", fontSize: ".75rem", fontWeight: 400,
        }}>Período geral</Box>
      ) : selected ? "Período próprio · " : "Geral · "}
      {dates}
    </Button>
    {!global && <Typography variant="caption" sx={{ display: "none", displayPrint: "block" }}>
      {selected ? "Período próprio · " : "Período geral · "}{dates}
    </Typography>}
    <Popover anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }} transformOrigin={{ vertical: "top", horizontal: "left" }}
      slotProps={{ paper: { id: dialogId, role: "dialog", "aria-label": global ? "Período geral" : "Período de " + title,
        sx: { width: 400, maxWidth: "calc(100vw - 32px)", p: 2, mt: .5 } } }}>
      <Stack spacing={1.5} component="form" onSubmit={event => {
        event.preventDefault();
        if (invalid) return;
        onApply(draft.preset === "global" ? undefined : { ...draft, preset: draft.preset === "day" ? "custom" : draft.preset });
        setAnchor(null);
      }}>
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>{global ? "Período geral" : title}</Typography>
          {global && <Typography variant="caption" color="text.secondary">{hint ?? "Aplicado aos cards que usam o período geral."}</Typography>}
        </Box>
        <TextField autoFocus select fullWidth size="small" label="Intervalo" value={draft.preset}
          onChange={event => changePreset(event.target.value as Draft["preset"])}>
          {!global && <MenuItem value="global">Período geral</MenuItem>}
          <MenuItem value="day">Dia</MenuItem>
          {coordinationPeriodOptions.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
        </TextField>
        {draft.preset === "day" ? (
          <TextField fullWidth size="small" type="date" label="Data" value={draft.endDate} error={invalid}
            onChange={event => setDraft({ ...draft, startDate: event.target.value, endDate: event.target.value })}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: minDate, max: today } }} />
        ) : draft.preset === "custom" ? <>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <TextField fullWidth size="small" type="date" label="Data inicial" value={draft.startDate} error={invalid}
              onChange={event => setDraft({ ...draft, startDate: event.target.value })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: minDate, max: today } }} />
            <TextField fullWidth size="small" type="date" label="Data final" value={draft.endDate} error={invalid}
              onChange={event => setDraft({ ...draft, endDate: event.target.value })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: minDate, max: today } }} />
          </Stack>
        </> : <Typography variant="caption" color="text.secondary">{formatCoordinationRange(draft)}</Typography>}
        {invalid && <Typography role="alert" color="error.main" variant="caption">
          {beforeMin ? "Selecione uma data a partir de " + minDate.split("-").reverse().join("/") + "." : draft.preset === "day" ? "Escolha uma data até hoje." : "Informe duas datas em ordem, com data final até hoje."}
        </Typography>}
        <Stack direction="row" spacing={1} sx={{ justifyContent: "flex-end" }}>
          <Button type="button" size="small" onClick={() => setAnchor(null)}>Cancelar</Button>
          <Button type="submit" size="small" variant="contained" disabled={invalid}>Aplicar período</Button>
        </Stack>
      </Stack>
    </Popover>
  </Box>;
}

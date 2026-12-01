import { useEffect, useState } from "react";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import { Alert, Autocomplete, Box, Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ExecutiveSection } from "./ExecutiveSection";
import { api } from "../services/api";
import { aliareColors } from "../theme/theme";
import {
  allCoordinationClients, coordinationClientLabel, coordinationPeriodOptions, coordinationPresetRange, coordinationRangeDays,
  defaultCoordinationClient, formatCoordinationRange, type CoordinationFilterValues, type CoordinationPreset,
} from "../utils/coordinationPeriod";

export function CoordinationFilters({ applied, onApply }: {
  applied: CoordinationFilterValues;
  onApply: (filters: CoordinationFilterValues) => void;
}) {
  const [draft, setDraft] = useState(applied);
  const [clients, setClients] = useState([defaultCoordinationClient]);
  const [clientsError, setClientsError] = useState(false);
  const days = coordinationRangeDays(draft);
  const valid = days > 0 && days <= 366;
  const changed = draft.startDate !== applied.startDate || draft.endDate !== applied.endDate
    || draft.periodPreset !== applied.periodPreset || draft.client !== applied.client || draft.slaTier !== applied.slaTier;

  useEffect(() => {
    const controller = new AbortController();
    void api.get<{ clients: string[] }>("/coordination/client-executive-report/clients", { signal: controller.signal })
      .then(response => {
        if (!controller.signal.aborted) setClients([...new Set([defaultCoordinationClient, ...response.data.clients])]);
      })
      .catch(() => { if (!controller.signal.aborted) setClientsError(true); });
    return () => controller.abort();
  }, []);

  function selectPeriod(periodPreset: CoordinationPreset) {
    const range = periodPreset === "custom" ? {} : coordinationPresetRange(periodPreset);
    setDraft(previous => ({ ...previous, ...range, periodPreset }));
  }

  return <ExecutiveSection title="Filtros da Coordenação" icon={<TuneOutlined />} accent={aliareColors.green}>
    <Box component="form" aria-label="Filtros da Coordenação" onSubmit={event => {
      event.preventDefault();
      if (changed && valid) onApply(draft);
    }}>
      <Stack spacing={1.5}>
        <Box sx={{
          display: "grid", gap: 1.5,
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1.7fr) minmax(0, 1fr)" },
        }}>
          <TextField select fullWidth size="small" label="Período da Central" value={draft.periodPreset}
            onChange={event => selectPeriod(event.target.value as CoordinationPreset)}>
            {coordinationPeriodOptions.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
          </TextField>
          <Autocomplete disableClearable openOnFocus size="small" options={[allCoordinationClients, ...clients]} value={draft.client}
            getOptionLabel={coordinationClientLabel}
            onChange={(_, client) => setDraft(previous => ({ ...previous, client }))}
            noOptionsText="Nenhum cliente da carteira encontrado"
            renderInput={params => <TextField {...params} label="Cliente do Painel Gerencial" />} />
          <TextField select fullWidth size="small" label="Perfil SLA do Painel Gerencial" value={draft.slaTier}
            onChange={event => setDraft(previous => ({ ...previous, slaTier: event.target.value as CoordinationFilterValues["slaTier"] }))}>
            <MenuItem value="auto">Automático pelo contrato</MenuItem>
            <MenuItem value="PADRAO">Simulação Padrão</MenuItem>
            <MenuItem value="VIP">Simulação VIP</MenuItem>
          </TextField>
        </Box>
        {draft.periodPreset === "custom" && <Box sx={{
          display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
          maxWidth: 440,
        }}>
          <TextField fullWidth type="date" label="Data inicial" size="small" value={draft.startDate} error={!valid}
            onChange={event => setDraft(previous => ({ ...previous, startDate: event.target.value }))}
            slotProps={{ inputLabel: { shrink: true } }} />
          <TextField fullWidth type="date" label="Data final" size="small" value={draft.endDate} error={!valid}
            onChange={event => setDraft(previous => ({ ...previous, endDate: event.target.value }))}
            slotProps={{ inputLabel: { shrink: true } }} />
        </Box>}
        {!valid && <Alert severity="error">Informe um intervalo válido de até 366 dias, com início até a data final.</Alert>}
        {clientsError && <Alert severity="warning">Não foi possível carregar a lista atualizada de clientes da carteira SIMER.</Alert>}
        <Stack direction={{ xs: "column", sm: "row" }} sx={{
          alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1, pt: 1.25, borderTop: "1px solid", borderColor: "divider",
        }}>
          <Typography aria-live="polite" variant="body2" color="text.secondary">
            Período aplicado · <strong>{formatCoordinationRange(applied)}</strong>
          </Typography>
          <Button type="submit" variant="contained" disabled={!changed || !valid} sx={{ textTransform: "none", minWidth: 0 }}>
            Aplicar filtros
          </Button>
        </Stack>
      </Stack>
    </Box>
  </ExecutiveSection>;
}

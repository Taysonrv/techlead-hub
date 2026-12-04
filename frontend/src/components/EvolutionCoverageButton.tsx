import { useEffect, useId, useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography,
} from "@mui/material";
import { api } from "../services/api";

type EvolutionCoverage = {
  synchronized: number;
  eligible: number;
  outsidePortfolio: number;
  outsideSupport: number;
  azure: { total: number; missingFromLocal: number } | null;
};

export function EvolutionCoverageButton() {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [coverage, setCoverage] = useState<EvolutionCoverage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void api.get<EvolutionCoverage>("/azure-devops/evolutions/coverage", {
      signal: controller.signal,
      timeout: 40_000,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setCoverage(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [open, attempt]);

  const check = () => {
    setCoverage(null);
    setFailed(false);
    setAttempt((previous) => previous + 1);
    setOpen(true);
  };
  const metrics = coverage ? [
    { label: "Evoluções sincronizadas na base local", value: coverage.synchronized },
    { label: "Visíveis em Evoluções antes dos filtros", value: coverage.eligible },
    { label: "Sem cliente principal da carteira SIMER", value: coverage.outsidePortfolio },
    { label: "Da carteira, sem criador reconhecido no suporte", value: coverage.outsideSupport },
    ...(coverage.azure ? [
      { label: "Evoluções encontradas no projeto Azure DevOps", value: coverage.azure.total },
      { label: "Do Azure, ainda ausentes na base local de evoluções", value: coverage.azure.missingFromLocal },
    ] : []),
  ] : [];

  return (
    <>
      <Button variant="outlined" onClick={check}>Conferir cobertura</Button>
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby={titleId} fullWidth maxWidth="sm">
        <DialogTitle id={titleId}>Cobertura de Evoluções</DialogTitle>
        <DialogContent>
          {failed && <Alert severity="error">Não foi possível consultar a cobertura das evoluções.</Alert>}
          {!coverage && !failed && (
            <Typography role="status" color="text.secondary">Consultando a base local e o projeto do Azure DevOps…</Typography>
          )}
          {coverage && (
            <Stack spacing={1.5}>
              <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 1.25 }}>
                {metrics.map(({ label, value }) => (
                  <Box key={label} sx={{ display: "contents" }}>
                    <Typography component="dt" variant="body2">{label}</Typography>
                    <Typography component="dd" variant="body2" sx={{ m: 0, textAlign: "right", fontWeight: 800 }}>
                      {value.toLocaleString("pt-BR")}
                    </Typography>
                  </Box>
                ))}
              </Box>
              {!coverage.azure && <Alert severity="warning">A comparação com o Azure DevOps está indisponível. Os números acima usam a base local.</Alert>}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          {(coverage || failed) && <Button onClick={check}>Consultar novamente</Button>}
          <Button onClick={() => setOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

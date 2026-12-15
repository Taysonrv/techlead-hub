import { MenuItem, Stack, TextField } from "@mui/material";
import { useId } from "react";
import { useFilters } from "../context/FiltersContext";
import { portfolioLabels, type Portfolio } from "../utils/portfolio";
import { PeriodFilter } from "./PeriodFilter";

export function PortfolioFilter({ onChange }: { onChange?: () => void }) {
  const { portfolio, setPortfolio } = useFilters();
  return <TextField id={useId()} select fullWidth size="small" label="Carteira" value={portfolio}
    onChange={event => { setPortfolio(event.target.value as Portfolio); onChange?.(); }}>
    {Object.entries(portfolioLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
  </TextField>;
}

export function PortfolioPeriodFilters() {
  return <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap
    sx={{ alignItems: { sm: "flex-start" }, flexWrap: "wrap", "& > .MuiTextField-root": { width: { xs: "100%", sm: 225 } } }}>
    <PortfolioFilter />
    <PeriodFilter />
  </Stack>;
}

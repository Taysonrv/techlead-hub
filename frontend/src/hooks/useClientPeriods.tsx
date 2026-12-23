import { useState } from "react";
import { ClientPeriodFilter, type ClientPeriods, type ClientPeriodSelection } from "../components/ClientPeriodFilter";
import { useFilters } from "../context/FiltersContext";

export function useClientPeriods(): ClientPeriods {
  const { period, setPeriod, startDate, endDate, today } = useFilters();
  const reference = new Date(today + "T12:00:00-03:00");
  const [overrides, setOverrides] = useState<Partial<Record<string, ClientPeriodSelection>>>({});
  const general: ClientPeriodSelection = { startDate, endDate, preset: period };

  return {
    general,
    rangeFor: key => overrides[key] ?? general,
    control: (key, title) => <ClientPeriodFilter title={title} selected={overrides[key]} general={general} reference={reference}
      onApply={value => setOverrides(current => ({ ...current, [key]: value }))} />,
    generalControl: <ClientPeriodFilter title="Clientes" selected={general} general={general} reference={reference} global
      onApply={value => {
        if (!value) return;
        setPeriod(value.preset, value);
      }} />,
  };
}

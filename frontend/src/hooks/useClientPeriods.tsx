import { useState } from "react";
import { ClientPeriodFilter, type ClientPeriods, type ClientPeriodSelection } from "../components/ClientPeriodFilter";
import { useFilters } from "../context/FiltersContext";
import { coordinationPresetRange, coordinationRangeDays } from "../utils/coordinationPeriod";

export function useClientPeriods(): ClientPeriods {
  const { period, setPeriod, startDate, setStartDate, endDate, setEndDate } = useFilters();
  const [reference] = useState(() => new Date());
  const [overrides, setOverrides] = useState<Partial<Record<string, ClientPeriodSelection>>>({});
  const currentMonth = coordinationPresetRange("month", reference);
  const custom = { startDate, endDate };
  const general: ClientPeriodSelection = period !== "custom"
    ? { ...coordinationPresetRange(period, reference), preset: period }
    : coordinationRangeDays(custom) && endDate <= currentMonth.endDate
      ? { ...custom, preset: period }
      : { ...currentMonth, preset: "month" };

  return {
    general,
    rangeFor: key => overrides[key] ?? general,
    control: (key, title) => <ClientPeriodFilter title={title} selected={overrides[key]} general={general} reference={reference}
      onApply={value => setOverrides(current => ({ ...current, [key]: value }))} />,
    generalControl: <ClientPeriodFilter title="Clientes" selected={general} general={general} reference={reference} global
      onApply={value => {
        if (!value) return;
        setPeriod(value.preset);
        if (value.preset === "custom") {
          setStartDate(value.startDate);
          setEndDate(value.endDate);
        }
      }} />,
  };
}

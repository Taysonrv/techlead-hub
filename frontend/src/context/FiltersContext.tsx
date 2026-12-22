/* oxlint-disable react/only-export-components -- provider and hook */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Portfolio } from "../utils/portfolio";
import { brasiliaDateKey, coordinationPeriodOptions, coordinationPresetRange, validOperationalRange,
  type CoordinationPreset, type CoordinationRange } from "../utils/coordinationPeriod";
import { clientDateBounds } from "../utils/clientPeriods";

export type PeriodOption = CoordinationPreset;
export const operationalPeriodOptions = coordinationPeriodOptions;

type FiltersContextData = CoordinationRange & {
  portfolio: Portfolio;
  setPortfolio: (value: Portfolio) => void;
  period: PeriodOption;
  setPeriod: (period: PeriodOption, dates?: CoordinationRange) => void;
  effectiveStartDate: Date;
  effectiveEndDate: Date;
  today: string;
  clients: string[];
  setClients: (clients: string[]) => void;
  analysts: string[];
  setAnalysts: (analysts: string[]) => void;
};

const FiltersContext = createContext<FiltersContextData | undefined>(undefined);

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [portfolio, setPortfolio] = useState<Portfolio>("production");
  const [clients, setClients] = useState<string[]>([]);
  const [analysts, setAnalysts] = useState<string[]>([]);
  const [today, setToday] = useState(() => brasiliaDateKey(new Date()));
  const [selection, select] = useState<{ period: PeriodOption; custom?: CoordinationRange }>({ period: "month" });

  // An open desktop session must cross midnight without a manual filter change.
  useEffect(() => {
    const update = () => setToday(brasiliaDateKey(new Date()));
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  const setPeriod = useCallback((period: PeriodOption, dates?: CoordinationRange) => {
    if (period === "custom") {
      if (!dates || !validOperationalRange(dates, today)) {
        select({ period: "month" });
        return;
      }
      select({ period, custom: { startDate: dates.startDate, endDate: dates.endDate } });
    } else {
      select({ period: operationalPeriodOptions.some(([key]) => key === period) ? period : "month" });
    }
  }, [today]);

  const bounds = useMemo(() => {
    const range = selection.period === "custom" ? selection.custom!
      : coordinationPresetRange(selection.period, new Date(today + "T12:00:00-03:00"));
    const { start, end } = clientDateBounds(range);
    return { ...range, effectiveStartDate: start, effectiveEndDate: end };
  }, [selection, today]);

  const value = useMemo(() => ({
    portfolio, setPortfolio, period: selection.period, setPeriod, ...bounds, today,
    clients, setClients, analysts, setAnalysts,
  }), [portfolio, selection, setPeriod, bounds, today, clients, analysts]);
  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function useFilters() {
  const context = useContext(FiltersContext);
  if (!context) throw new Error("useFilters precisa ser utilizado dentro de FiltersProvider.");
  return context;
}

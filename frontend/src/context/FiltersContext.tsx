/* oxlint-disable react/only-export-components -- provider/hook/helper exports are intentional in this module */
import {
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";

import type {
  ReactNode,
} from "react";

import type { Portfolio } from "../utils/portfolio";

export type PeriodOption =
  | "7d"
  | "30d"
  | "60d"
  | "90d"
  | "month"
  | "lastMonth"
  | "semester"
  | "year"
  | "custom";

export const operationalPeriodOptions: ReadonlyArray<readonly [PeriodOption, string]> = [
  ["7d", "Últimos 7 dias"],
  ["30d", "Últimos 30 dias"],
  ["60d", "Últimos 60 dias"],
  ["90d", "Últimos 90 dias"],
  ["month", "Este mês"],
  ["lastMonth", "Mês passado"],
  ["semester", "Este semestre"],
  ["year", "Este ano"],
  ["custom", "Personalizado"],
];

type FiltersContextData = {
  portfolio: Portfolio;
  setPortfolio: (value: Portfolio) => void;
  period: PeriodOption;
  setPeriod: (
    period: PeriodOption
  ) => void;

  startDate: string;
  setStartDate: (
    date: string
  ) => void;

  endDate: string;
  setEndDate: (
    date: string
  ) => void;

  effectiveStartDate: Date;
  effectiveEndDate: Date;

  clients: string[];
  setClients: (clients: string[]) => void;
  analysts: string[];
  setAnalysts: (analysts: string[]) => void;
};

type FiltersProviderProps = {
  children: ReactNode;
};

const FiltersContext =
  createContext<
    FiltersContextData | undefined
  >(undefined);

export function FiltersProvider({
  children,
}: FiltersProviderProps) {
  const [
    period,
    setPeriod,
  ] =
    useState<PeriodOption>(
      "month"
    );

  const [
    startDate,
    setStartDate,
  ] =
    useState("");

  const [portfolio, setPortfolio] = useState<Portfolio>("production");
  const [clients, setClients] = useState<string[]>([]);
  const [analysts, setAnalysts] = useState<string[]>([]);

  const [
    endDate,
    setEndDate,
  ] =
    useState("");

  const {
    effectiveStartDate,
    effectiveEndDate,
  } = useMemo(() => {
    const now =
      new Date();

    const end =
      endOfDay(now);

    let start =
      startOfDay(now);

    if (
      period === "7d"
    ) {
      start.setDate(
        start.getDate() - 7
      );
    }

    if (
      period === "30d"
    ) {
      start.setDate(
        start.getDate() - 30
      );
    }

    if (period === "60d") {
      start.setDate(start.getDate() - 60);
    }

    if (period === "90d") {
      start.setDate(start.getDate() - 90);
    }

    if (period === "month") {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    }

    if (period === "lastMonth") {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      return {
        effectiveStartDate: start,
        effectiveEndDate: lastMonthEnd,
      };
    }

    if (period === "semester") {
      start = new Date(now.getFullYear(), now.getMonth() < 6 ? 0 : 6, 1, 0, 0, 0, 0);
    }

    if (period === "year") {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    }

    if (
      period === "custom"
    ) {
      const customStart =
        parseLocalDate(
          startDate,
          false
        );

      const customEnd =
        parseLocalDate(
          endDate,
          true
        );

      if (
        customStart &&
        customEnd
      ) {
        if (
          customStart <=
          customEnd
        ) {
          return {
            effectiveStartDate:
              customStart,

            effectiveEndDate:
              customEnd,
          };
        }

        return {
          effectiveStartDate:
            customEnd,

          effectiveEndDate:
            customStart,
        };
      }
    }

    return {
      effectiveStartDate:
        start,

      effectiveEndDate:
        end,
    };
  }, [
    period,
    startDate,
    endDate,
  ]);

  const value =
    useMemo<
      FiltersContextData
    >(
      () => ({
        portfolio, setPortfolio,
        period,
        setPeriod,

        startDate,
        setStartDate,

        endDate,
        setEndDate,

        effectiveStartDate,
        effectiveEndDate,
        clients,
        setClients,
        analysts,
        setAnalysts,
      }),
      [
        portfolio, period,
        startDate,
        endDate,
        effectiveStartDate,
        effectiveEndDate,
        clients,
        analysts,
      ]
    );

  return (
    <FiltersContext.Provider
      value={value}
    >
      {children}
    </FiltersContext.Provider>
  );
}

export function useFilters() {
  const context =
    useContext(
      FiltersContext
    );

  if (!context) {
    throw new Error(
      "useFilters precisa ser utilizado dentro de FiltersProvider."
    );
  }

  return context;
}

/* =========================================================
   UTILITÁRIOS DE DATA
========================================================= */

function startOfDay(
  date: Date
) {
  const result =
    new Date(date);

  result.setHours(
    0,
    0,
    0,
    0
  );

  return result;
}

function endOfDay(
  date: Date
) {
  const result =
    new Date(date);

  result.setHours(
    23,
    59,
    59,
    999
  );

  return result;
}

function parseLocalDate(
  value: string,
  endOfSelectedDay: boolean
) {
  if (!value) {
    return null;
  }

  const [
    year,
    month,
    day,
  ] =
    value
      .split("-")
      .map(Number);

  if (
    !year ||
    !month ||
    !day
  ) {
    return null;
  }

  const result =
    new Date(
      year,
      month - 1,
      day
    );

  if (
    Number.isNaN(
      result.getTime()
    )
  ) {
    return null;
  }

  if (
    endOfSelectedDay
  ) {
    result.setHours(
      23,
      59,
      59,
      999
    );
  } else {
    result.setHours(
      0,
      0,
      0,
      0
    );
  }

  return result;
}

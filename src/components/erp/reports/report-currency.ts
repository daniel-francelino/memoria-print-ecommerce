import { createContext, useCallback, useContext } from "react";
import { CURRENCY, formatCompact, formatMoney, LOCALE } from "@/lib/shared/format";

const ReportCurrencyContext = createContext<string>(CURRENCY);

export const ReportCurrencyProvider = ReportCurrencyContext.Provider;

export const useReportCurrency = () => useContext(ReportCurrencyContext);

export const currencySymbol = (currency: string) =>
  new Intl.NumberFormat(LOCALE, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
    .formatToParts(0)
    .find((part) => part.type === "currency")?.value ?? currency;

export function useReportMoney() {
  const currency = useReportCurrency();
  return useCallback((cents: number) => formatMoney(cents, currency), [currency]);
}

export function useReportAxisMoney() {
  const currency = useReportCurrency();
  return useCallback(
    (cents: number) => `${formatCompact(cents / 100)} ${currencySymbol(currency)}`,
    [currency],
  );
}

import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { shopCurrenciesQuery } from "@/lib/site/shop/catalog-queries";
import {
  currencyOverride,
  readCurrency,
  readServerCurrency,
  rememberCurrency,
  selectCurrency,
  subscribeCurrency,
} from "@/lib/site/shop/currency-store";

export const useSelectedCurrency = () => {
  const currencies = useQuery(shopCurrenciesQuery);
  const { market } = useSelectedMarket();
  const chosen = useSyncExternalStore(subscribeCurrency, readCurrency, readServerCurrency);
  const released = currencies.data ?? [];
  const currency = selectCurrency(released, chosen, market?.currency);
  const requestCurrency = currencyOverride(currency?.code, market?.currency);
  return { released, currency, requestCurrency, select: rememberCurrency } as const;
};

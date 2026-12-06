import { useQuery } from "@tanstack/react-query";
import { PriceDriftCard } from "@/components/erp/markets/price-drift-card";
import { PriceSuggestionsPanel } from "@/components/erp/markets/price-suggestions-panel";
import { getReleasedCurrencies } from "@/lib/erp/markets/price-suggestions.functions";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

export function PriceTools({ marketId }: { marketId: string }) {
  const auth = useAuth();
  const allowed = can(auth, Action.Markets.View) && can(auth, Action.Costs.View);
  const query = useQuery({
    queryKey: [QueryKey.PriceToolCurrencies],
    queryFn: () => getReleasedCurrencies(),
    enabled: allowed,
  });
  const data = query.data;
  if (!allowed || !data?.ok) return null;

  return (
    <>
      <PriceSuggestionsPanel marketId={marketId} currencies={data.currencies} />
      <PriceDriftCard marketId={marketId} currencies={data.currencies} />
    </>
  );
}

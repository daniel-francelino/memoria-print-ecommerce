import { createFileRoute } from "@tanstack/react-router";
import { MarketCriteriaPanel } from "@/components/erp/markets/market-criteria-panel";
import { MarketForm } from "@/components/erp/markets/market-form";
import { MarketHistory } from "@/components/erp/markets/market-history";
import { MarketShippingSwitches } from "@/components/erp/markets/market-shipping-switches";
import { MarketStateActions } from "@/components/erp/markets/market-state-actions";
import { MarketStateBadge } from "@/components/erp/markets/market-state-badge";
import { PriceTools } from "@/components/erp/markets/price-tools";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { getMarket } from "@/lib/erp/markets/markets.functions";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";

export const Route = createFileRoute("/admin/_app/(erp)/markets/$marketId")({
  head: adminHead("Mercado"),
  beforeLoad: ({ context }) => requireAction(context, Action.Markets.View),
  loader: ({ params }) => getMarket({ data: { id: params.marketId } }),
  pendingComponent: () => <PageSkeleton />,
  component: MarketPage,
});

function MarketPage() {
  const result = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Mercado indisponível"
        message={result.message}
        backTo="/admin/markets"
        backLabel="Voltar aos mercados"
      />
    );
  }

  const { market } = result;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title={market.name}
        description={`${market.countryCode} · ${market.currency}`}
        breadcrumbs={[
          { label: "Administração" },
          { label: "Mercados", to: "/admin/markets" },
          { label: market.name },
        ]}
        actions={
          <>
            <MarketStateBadge state={market.state} />
            <MarketStateActions market={market} />
          </>
        }
      />
      <MarketCriteriaPanel market={market} />
      <MarketForm
        key={market.version}
        market={market}
        readOnly={!can(auth, Action.Markets.Configure)}
      />
      <MarketShippingSwitches market={market} />
      <PriceTools marketId={market.id} />
      <MarketHistory log={market.log} />
    </div>
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryGate, InlineNote } from "@/components/erp/catalog/external-supply-parts";
import { VariantMarketPricesCard } from "@/components/erp/catalog/variant-market-prices-card";
import { VariantPodDestinationsCard } from "@/components/erp/catalog/variant-pod-destinations-card";
import { VariantPodLinkCard } from "@/components/erp/catalog/variant-pod-link-card";
import { VariantPodQuotesCard } from "@/components/erp/catalog/variant-pod-quotes-card";
import { VariantPodReadinessCard } from "@/components/erp/catalog/variant-pod-readiness-card";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getVariantMarketPricing } from "@/lib/erp/markets/pricing.functions";
import { listVariantQuoteDetails } from "@/lib/erp/markets/quote-details.functions";
import {
  getVariantPodAvailability,
  getVariantPodLink,
  getVariantPodReadiness,
  listPodProviders,
} from "@/lib/erp/pod/links.functions";
import {
  PodAvailabilityState,
  podAvailabilityMessages,
  type PodAvailabilityView,
} from "@/lib/erp/pod/product-availability";
import { QueryKey } from "@/lib/shared/query-keys";

const READINESS = "readiness";
const AVAILABILITY_STALE_MS = 60_000;
const FAILED_AVAILABILITY: PodAvailabilityView = {
  state: PodAvailabilityState.Unknown,
  message: podAvailabilityMessages.unknown,
  regions: [],
};

export function VariantExternalSupply({
  variantId,
  supply,
}: {
  variantId: string;
  supply: string;
}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const canPod = can(auth, Action.Pod.View);
  const canCosts = can(auth, Action.Costs.View);
  const canMarkets = can(auth, Action.Markets.View);
  const canLink = can(auth, Action.Pod.Link);
  const canWrite = can(auth, Action.Markets.Configure) && can(auth, Action.Prices.Update);
  const canRefresh = canLink && canCosts && canPod && canMarkets;

  const link = useQuery({
    queryKey: [QueryKey.PodLinks, variantId],
    queryFn: () => getVariantPodLink({ data: { variantId } }),
    enabled: canPod,
  });
  const providers = useQuery({
    queryKey: [QueryKey.PodProviders],
    queryFn: () => listPodProviders(),
    enabled: canPod,
  });
  const quotes = useQuery({
    queryKey: [QueryKey.PodCostQuotes, variantId],
    queryFn: () => listVariantQuoteDetails({ data: { variantId } }),
    enabled: canPod && canCosts,
  });
  const readiness = useQuery({
    queryKey: [QueryKey.PodLinks, READINESS, variantId],
    queryFn: () => getVariantPodReadiness({ data: { variantId } }),
    enabled: canPod && canCosts && canMarkets,
  });
  const availability = useQuery({
    queryKey: [QueryKey.PodLinks, "availability", variantId],
    queryFn: () => getVariantPodAvailability({ data: { variantId } }),
    enabled: canPod,
    staleTime: AVAILABILITY_STALE_MS,
  });
  const pricing = useQuery({
    queryKey: [QueryKey.MarketPrices, variantId],
    queryFn: () => getVariantMarketPricing({ data: { variantId } }),
    enabled: canMarkets,
  });

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [QueryKey.PodLinks] }),
      queryClient.invalidateQueries({ queryKey: [QueryKey.PodCostQuotes] }),
      queryClient.invalidateQueries({ queryKey: [QueryKey.MarketPrices] }),
    ]);
  };

  const countries =
    pricing.data?.ok === true
      ? pricing.data.pricing.markets.map((item) => ({ code: item.countryCode, name: item.name }))
      : [];

  return (
    <div className="space-y-6">
      {canPod ? (
        <QueryGate
          result={link.data && providers.data ? mergeResults(link.data, providers.data) : undefined}
          isError={link.isError || providers.isError}
          onRetry={() => Promise.all([link.refetch(), providers.refetch()])}
          errorTitle="Não foi possível carregar o vínculo"
        >
          {(data) => (
            <>
              <VariantPodLinkCard
                key={data.link ? `${data.link.id}-${data.link.version}` : "no-link"}
                variantId={variantId}
                supply={supply}
                link={data.link}
                providers={data.providers}
                canLink={canLink}
                onChanged={refresh}
              />
              <VariantPodDestinationsCard
                key={`dest-${data.link?.id ?? "none"}-${data.link?.version ?? 0}-${data.link?.destinations.map((item) => item.version).join(".") ?? ""}`}
                link={data.link}
                countries={countries}
                canLink={canLink}
                onChanged={refresh}
              />
            </>
          )}
        </QueryGate>
      ) : (
        <InlineNote>Você não tem permissão para ver o vínculo com o fornecedor.</InlineNote>
      )}

      {canPod && canCosts ? (
        <QueryGate
          result={quotes.data}
          isError={quotes.isError}
          onRetry={() => quotes.refetch()}
          errorTitle="Não foi possível carregar as cotações"
        >
          {(data) => (
            <VariantPodQuotesCard
              variantId={variantId}
              quotes={data.quotes}
              hasLink={link.data?.ok === true && link.data.link !== null}
              canRefresh={canRefresh}
              onChanged={refresh}
            />
          )}
        </QueryGate>
      ) : (
        <InlineNote>Cotações de custo exigem permissão para ver custos.</InlineNote>
      )}

      {canPod && canCosts && canMarkets ? (
        <QueryGate
          result={readiness.data}
          isError={readiness.isError}
          onRetry={() => readiness.refetch()}
          errorTitle="Não foi possível avaliar a prontidão"
        >
          {(data) => (
            <VariantPodReadinessCard
              countries={data.countries}
              names={countries}
              availability={
                availability.isError
                  ? FAILED_AVAILABILITY
                  : availability.data === undefined
                    ? null
                    : availability.data.ok
                      ? availability.data.availability
                      : FAILED_AVAILABILITY
              }
            />
          )}
        </QueryGate>
      ) : (
        <InlineNote>
          A prontidão por país exige permissão para ver fornecedor, custos e mercados.
        </InlineNote>
      )}

      {canMarkets ? (
        <QueryGate
          result={pricing.data}
          isError={pricing.isError}
          onRetry={() => pricing.refetch()}
          errorTitle="Não foi possível carregar os preços"
        >
          {(data) => (
            <VariantMarketPricesCard
              variantId={variantId}
              pricing={data.pricing}
              canWrite={canWrite}
              canCosts={canCosts}
              onChanged={refresh}
            />
          )}
        </QueryGate>
      ) : (
        <InlineNote>Os preços por mercado exigem permissão para ver mercados.</InlineNote>
      )}
    </div>
  );
}

function mergeResults(
  link: Awaited<ReturnType<typeof getVariantPodLink>>,
  providers: Awaited<ReturnType<typeof listPodProviders>>,
) {
  if (!link.ok) return link;
  if (!providers.ok) return providers;
  return { ok: true as const, link: link.link, providers: providers.providers };
}

import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { isPodError } from "@/lib/shared/pod/errors";
import { QuoteSource } from "@/lib/shared/markets/pricing-types";
import { logError } from "@/lib/shared/logger";
import { denied, fail, invalid, notFound, type Result } from "@/lib/shared/server-utils";
import { requireAllActions } from "./guards";
import {
  PodResolutionCode,
  PodResolutionError,
  POD_RECENT_KEY,
  POD_NOT_ATTEMPTED_KEY,
  skippedOutcome,
  splitFreshTargets,
  refreshCountryQuotes,
  type CountryRefreshOutcome,
  type QuoteTarget,
} from "./quote-refresh";
import { podRefreshQuotesInput, podVariantRefInput } from "./schemas";
import {
  PodDestinationStatus,
  PodLinkStatus,
  POD_QUOTE_FRESH_MINUTES,
  POD_QUOTE_MAX_COUNTRIES,
  type PodQuoteView,
} from "./types";

export const listVariantPodQuotes = createServerFn({ method: "GET" })
  .validator(podVariantRefInput)
  .handler(async ({ data }): Promise<Result<{ quotes: PodQuoteView[] }>> => {
    const caller = await requireAllActions([Action.Pod.View, Action.Costs.View]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("pod_cost_quotes_current")
      .select("*")
      .eq("variant_id", data.variantId)
      .order("country_code");
    if (error) return fail(error, "Não foi possível carregar as cotações de custo.");
    return {
      ok: true,
      quotes: (rows ?? []).map((row) => ({
        id: row.id ?? 0,
        provider: row.provider ?? "",
        productUid: row.product_uid ?? "",
        country: row.country_code ?? "",
        region: row.region,
        currency: row.currency ?? "",
        productCents: row.product_cents,
        shippingCents: row.shipping_cents,
        shipmentMethod: row.shipment_method,
        etaMinDays: row.eta_min_days,
        etaMaxDays: row.eta_max_days,
        quoteRef: row.quote_ref,
        quotedAt: row.quoted_at ?? "",
        validUntil: row.valid_until,
      })),
    };
  });

export type RefreshOutcomeView = {
  country: string;
  ok: boolean;
  recorded: number;
  pending: number;
  retryable: boolean;
  notAttempted: boolean;
  message: string | null;
};

const toOutcomeView = (outcome: CountryRefreshOutcome): RefreshOutcomeView =>
  outcome.ok
    ? {
        country: outcome.country,
        ok: true,
        recorded: outcome.recorded,
        pending: outcome.pending,
        retryable: false,
        notAttempted: false,
        message: null,
      }
    : {
        country: outcome.country,
        ok: false,
        recorded: outcome.recorded,
        pending: 0,
        retryable: outcome.retryable,
        notAttempted: outcome.notAttempted,
        message: dbErrorMessage(outcome.failureKey, "Não foi possível atualizar a cotação."),
      };

export const refreshVariantPodQuotes = createServerFn({ method: "POST" })
  .validator(podRefreshQuotesInput)
  .handler(async ({ data }): Promise<Result<{ outcomes: RefreshOutcomeView[] }>> => {
    const caller = await requireAllActions([
      Action.Pod.Link,
      Action.Costs.View,
      Action.Pod.View,
      Action.Markets.View,
    ]);
    if (!caller) return denied;

    const { data: links, error: linkError } = await caller.supabase
      .from("pod_variant_links")
      .select("id, provider, product_uid")
      .eq("variant_id", data.variantId)
      .neq("status", PodLinkStatus.Retired)
      .limit(1);
    if (linkError) return fail(linkError, "Não foi possível carregar o vínculo.");
    const link = links?.[0];
    if (!link) return notFound("Vínculo com o fornecedor de impressão não encontrado.");

    const [provider, destinations, markets] = await Promise.all([
      caller.supabase
        .from("pod_providers")
        .select("active")
        .eq("code", link.provider)
        .maybeSingle(),
      caller.supabase
        .from("pod_variant_destinations")
        .select("country_code, status")
        .eq("link_id", link.id)
        .neq("status", PodDestinationStatus.Unavailable),
      caller.supabase.from("markets").select("country_code, currency"),
    ]);
    const failure = provider.error ?? destinations.error ?? markets.error;
    if (failure) return fail(failure, "Não foi possível preparar a atualização das cotações.");

    const currencyByCountry = new Map(
      (markets.data ?? []).map((market) => [market.country_code, market.currency]),
    );
    const requested = data.countries ? new Set(data.countries) : null;
    const targets: QuoteTarget[] = [];
    for (const destination of destinations.data ?? []) {
      const currency = currencyByCountry.get(destination.country_code);
      if (!currency) continue;
      if (requested && !requested.has(destination.country_code)) continue;
      targets.push({ country: destination.country_code, currency });
    }
    if (targets.length === 0) return invalid("Não há destinos disponíveis para cotar.");

    const { data: current, error: currentError } = await caller.supabase
      .from("pod_cost_quotes_current")
      .select("country_code, quoted_at, valid_until")
      .eq("variant_id", data.variantId);
    if (currentError) return fail(currentError, "Não foi possível verificar as cotações atuais.");
    const split = splitFreshTargets(
      targets,
      (current ?? []).map((row) => ({
        country: row.country_code ?? "",
        quotedAt: row.quoted_at ?? "",
        validUntil: row.valid_until,
      })),
      new Date(),
      data.force ? 0 : POD_QUOTE_FRESH_MINUTES,
    );
    if (split.stale.length === 0) {
      return invalid(
        `Já existe uma cotação recente (menos de ${POD_QUOTE_FRESH_MINUTES} minutos) para estes destinos. Use «forçar» para cotar de novo.`,
      );
    }
    const toQuote = split.stale.slice(0, POD_QUOTE_MAX_COUNTRIES);
    const skipped: CountryRefreshOutcome[] = [
      ...split.fresh.map((item) => skippedOutcome(item.country, POD_RECENT_KEY)),
      ...split.stale
        .slice(POD_QUOTE_MAX_COUNTRIES)
        .map((item) => skippedOutcome(item.country, POD_NOT_ATTEMPTED_KEY)),
    ];

    const productUid = link.product_uid;
    let outcomes: CountryRefreshOutcome[];
    try {
      const { podProviderFor } = await import("./provider-factory.server");
      const podProvider = podProviderFor(link.provider, provider.data);
      outcomes = await refreshCountryQuotes({
        provider: podProvider,
        productUid,
        targets: toQuote,
        record: async (record) => {
          const { error } = await caller.supabase.rpc("pod_record_quote", {
            p_variant: data.variantId,
            p_provider: link.provider,
            p_product_uid: productUid,
            p_source: QuoteSource.Provider,
            p_country: record.country,
            p_region: null,
            p_currency: record.currency,
            p_product_cents: record.productCents,
            p_shipping_cents: record.shippingCents,
            p_shipment_method: record.shipmentMethod,
            p_eta_min_days: record.etaMinDays,
            p_eta_max_days: record.etaMaxDays,
            p_quote_ref: record.quoteRef,
            p_valid_until: record.validUntil,
          });
          return error ? error.message : null;
        },
      });
    } catch (error) {
      if (error instanceof PodResolutionError) {
        return {
          ok: false,
          code: error.code === PodResolutionCode.NotFound ? "not_found" : "invalid",
          message: dbErrorMessage(error.code, "Não foi possível usar o fornecedor de impressão."),
        };
      }
      logError(
        "pod quote refresh failed",
        isPodError(error) ? error.code : error instanceof Error ? error.name : "unknown",
      );
      return { ok: false, code: "unavailable", message: "Não foi possível atualizar as cotações." };
    }
    return { ok: true, outcomes: [...outcomes, ...skipped].map(toOutcomeView) };
  });

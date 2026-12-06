import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireAllActions } from "@/lib/erp/pod/guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { CURRENCY } from "@/lib/shared/format";
import {
  DEFAULT_ENDING_CENTS,
  priceDriftInput,
  priceSuggestionsInput,
  saveDraftsInput,
} from "./price-suggestions-schemas";
import type { PriceDrift, PriceSuggestions, SaveDraftsOutcome } from "./price-suggestions-types";
import { AMOUNT_BELOW_MINIMUM_MESSAGE } from "./price-suggestions-view";

const SAVE_FALLBACK = "Não foi possível guardar o rascunho.";

export const getReleasedCurrencies = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ currencies: string[] }>> => {
    const caller = await requireAllActions([Action.Markets.View, Action.Costs.View]);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("currencies")
      .select("code")
      .eq("active", true)
      .neq("code", CURRENCY)
      .order("code");
    if (error) return fail(error, "Não foi possível carregar as moedas libertadas.");
    return { ok: true, currencies: (data ?? []).map((row) => row.code) };
  },
);

export const getPriceSuggestions = createServerFn({ method: "GET" })
  .validator(priceSuggestionsInput)
  .handler(async ({ data }): Promise<Result<{ suggestions: PriceSuggestions }>> => {
    const caller = await requireAllActions([Action.Markets.View, Action.Costs.View]);
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("market_price_suggest", {
      p_market: data.marketId,
      p_currency: data.currency,
      p_ending_cents: data.endingCents,
    });
    if (error) return fail(error, "Não foi possível calcular as sugestões de preço.");
    return {
      ok: true,
      suggestions: {
        currency: data.currency,
        endingCents: data.endingCents,
        rows: (rows ?? []).map((row) => ({
          variantId: row.variant_id,
          sku: row.sku,
          productName: row.product_name,
          eurPriceCents: row.eur_price_cents,
          currentPriceId: row.current_price_id,
          currentState: row.current_state,
          currentPriceCents: row.current_price_cents,
          currentVersion: row.current_version,
          suggestedPriceCents: row.suggested_price_cents,
          minPriceCents: row.min_price_cents,
          shortfallCents: row.shortfall_cents,
          status: row.status,
          differs: row.differs,
          fxAsOf: row.fx_as_of,
          fxRateAgeHours: row.fx_rate_age_hours,
          quoteEnvironment: row.quote_environment,
          quoteSource: row.quote_source,
          quoteAgeHours: row.quote_age_hours,
          quoteStale: row.quote_stale,
        })),
      },
    };
  });

export const getPriceDrift = createServerFn({ method: "GET" })
  .validator(priceDriftInput)
  .handler(async ({ data }): Promise<Result<{ drift: PriceDrift }>> => {
    const caller = await requireAllActions([Action.Markets.View, Action.Costs.View]);
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("market_price_drift_report", {
      p_market: data.marketId,
      p_currency: data.currency,
      p_warning_bps: data.warningBps,
      p_ending_cents: data.endingCents,
    });
    if (error) return fail(error, "Não foi possível calcular o relatório de desvio.");
    return {
      ok: true,
      drift: {
        currency: data.currency,
        warningBps: data.warningBps,
        rows: (rows ?? []).map((row) => ({
          priceId: row.price_id,
          variantId: row.variant_id,
          sku: row.sku,
          productName: row.product_name,
          priceCents: row.price_cents,
          band: row.band,
          status: row.status,
          marginCents: row.margin_cents,
          marginRequiredCents: row.margin_required_cents,
          minPriceCents: row.min_price_cents,
          shortfallCents: row.shortfall_cents,
          suggestedPriceCents: row.suggested_price_cents,
          fxAsOf: row.fx_as_of,
          fxRateAgeHours: row.fx_rate_age_hours,
          quoteEnvironment: row.quote_environment,
          quoteSource: row.quote_source,
          quoteAgeHours: row.quote_age_hours,
          quoteStale: row.quote_stale,
        })),
      },
    };
  });

export const saveSuggestedDrafts = createServerFn({ method: "POST" })
  .validator(saveDraftsInput)
  .handler(async ({ data }): Promise<Result<{ outcomes: SaveDraftsOutcome[] }>> => {
    const caller = await requireAllActions([
      Action.Markets.Configure,
      Action.Prices.Update,
      Action.Costs.View,
      Action.Markets.View,
    ]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase.rpc("market_price_suggest", {
      p_market: data.marketId,
      p_currency: data.currency,
      p_ending_cents: DEFAULT_ENDING_CENTS,
    });
    if (error) return fail(error, "Não foi possível validar os preços antes de guardar.");
    const minimumBy = new Map((rows ?? []).map((row) => [row.variant_id, row.min_price_cents]));

    const outcomes: SaveDraftsOutcome[] = [];
    for (const item of data.items) {
      const minimum = minimumBy.get(item.variantId);
      if (minimum === undefined || minimum === null || item.priceCents < minimum) {
        outcomes.push({
          variantId: item.variantId,
          ok: false,
          message: AMOUNT_BELOW_MINIMUM_MESSAGE,
        });
        continue;
      }
      const { error: saveError } = await caller.supabase.rpc("market_price_set", {
        p_market: data.marketId,
        p_variant: item.variantId,
        p_price_cents: item.priceCents,
        p_version: item.version,
        p_currency: data.currency,
      });
      outcomes.push({
        variantId: item.variantId,
        ok: !saveError,
        message: saveError ? fail(saveError, SAVE_FALLBACK).message : null,
      });
    }
    return { ok: true, outcomes };
  });

import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { requireAllActions } from "@/lib/erp/pod/guards";
import { parseMarginShortfall } from "@/lib/shared/markets/unit-economics";
import { marketPriceSetInput, marketPriceVersionInput } from "@/lib/shared/markets/pricing-schemas";
import { PriceState, type PriceEvent } from "@/lib/shared/markets/pricing-types";
import type { MarketState } from "@/lib/shared/markets/types";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { variantRefInput } from "./pricing-schemas";
import { parseEconomicsPayload, shortfallMessage } from "./pricing-view";
import type {
  MarketEconomicsView,
  MarketPriceLogView,
  MarketPriceView,
  VariantMarketPriceRow,
  VariantMarketPricing,
} from "./pricing-types";

const HISTORY_LIMIT = 30;

type CostDetails = {
  failure: ReturnType<typeof fail> | null;
  economics: Map<string, MarketEconomicsView | null>;
  history: MarketPriceLogView[];
};

const emptyCostDetails = (): CostDetails => ({ failure: null, economics: new Map(), history: [] });

async function loadCostDetails(
  caller: Caller,
  variantId: string,
  marketIds: string[],
): Promise<CostDetails> {
  const result = emptyCostDetails();
  const [calculations, log] = await Promise.all([
    Promise.all(
      marketIds.map((marketId) =>
        caller.supabase.rpc("market_unit_economics", {
          p_variant: variantId,
          p_market: marketId,
          p_strict: true,
        }),
      ),
    ),
    caller.supabase
      .from("market_variant_price_log")
      .select("id, market_id, event, price_cents, previous_price_cents, currency, created_at")
      .eq("variant_id", variantId)
      .order("id", { ascending: false })
      .limit(HISTORY_LIMIT),
  ]);
  const economicsError = calculations.find((item) => item.error)?.error;
  if (economicsError) {
    return {
      ...result,
      failure: fail(economicsError, "Não foi possível calcular a economia dos preços."),
    };
  }
  if (log.error) {
    return {
      ...result,
      failure: fail(log.error, "Não foi possível carregar o histórico de preços."),
    };
  }
  marketIds.forEach((marketId, index) => {
    result.economics.set(marketId, parseEconomicsPayload(calculations[index]?.data));
  });
  result.history = (log.data ?? []).map((item) => ({
    id: item.id,
    marketId: item.market_id,
    event: item.event as PriceEvent,
    priceCents: item.price_cents,
    previousPriceCents: item.previous_price_cents,
    currency: item.currency,
    createdAt: item.created_at,
  }));
  return result;
}

export const getVariantMarketPricing = createServerFn({ method: "GET" })
  .validator(variantRefInput)
  .handler(async ({ data }): Promise<Result<{ pricing: VariantMarketPricing }>> => {
    const caller = await requireActionServer(Action.Markets.View);
    if (!caller) return denied;
    const canSeeEconomics = (await requireActionServer(Action.Costs.View)) !== null;

    const [markets, prices] = await Promise.all([
      caller.supabase
        .from("markets")
        .select("id, country_code, name, state, currency")
        .order("name"),
      caller.supabase
        .from("market_variant_prices")
        .select("id, market_id, state, price_cents, currency, version, activated_at, updated_at")
        .eq("variant_id", data.variantId)
        .in("state", [PriceState.Draft, PriceState.Active]),
    ]);
    const failure = markets.error ?? prices.error;
    if (failure) return fail(failure, "Não foi possível carregar os preços por mercado.");

    const priceBy = (marketId: string, state: PriceState): MarketPriceView | null => {
      const row = (prices.data ?? []).find(
        (item) => item.market_id === marketId && item.state === state,
      );
      return row
        ? {
            id: row.id,
            state,
            priceCents: row.price_cents,
            currency: row.currency,
            version: row.version,
            activatedAt: row.activated_at,
            updatedAt: row.updated_at,
          }
        : null;
    };

    const details = canSeeEconomics
      ? await loadCostDetails(
          caller,
          data.variantId,
          (markets.data ?? []).map((market) => market.id),
        )
      : emptyCostDetails();
    if (details.failure) return details.failure;
    const economicsBy = details.economics;
    const history = details.history;

    const rows: VariantMarketPriceRow[] = (markets.data ?? []).map((market) => ({
      marketId: market.id,
      countryCode: market.country_code,
      name: market.name,
      state: market.state as MarketState,
      currency: market.currency,
      active: priceBy(market.id, PriceState.Active),
      draft: priceBy(market.id, PriceState.Draft),
      economics: economicsBy.get(market.id) ?? null,
    }));
    return {
      ok: true,
      pricing: { variantId: data.variantId, canSeeEconomics, markets: rows, history },
    };
  });

export const setVariantMarketPrice = createServerFn({ method: "POST" })
  .validator(marketPriceSetInput)
  .handler(async ({ data }): Promise<Result<{ priceId: string }>> => {
    const caller = await requireAllActions([Action.Markets.Configure, Action.Prices.Update]);
    if (!caller) return denied;

    const { data: priceId, error } = await caller.supabase.rpc("market_price_set", {
      p_market: data.marketId,
      p_variant: data.variantId,
      p_price_cents: data.priceCents,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o rascunho do preço.");
    return { ok: true, priceId };
  });

export const activateMarketPrice = createServerFn({ method: "POST" })
  .validator(marketPriceVersionInput)
  .handler(async ({ data }): Promise<Result<{ economics: MarketEconomicsView | null }>> => {
    const caller = await requireAllActions([
      Action.Markets.Configure,
      Action.Prices.Update,
      Action.Costs.View,
    ]);
    if (!caller) return denied;

    const { data: economics, error } = await caller.supabase.rpc("market_price_activate", {
      p_price: data.priceId,
      p_version: data.version,
    });
    if (error) {
      const failure = fail(error, "Não foi possível ativar o preço.");
      const shortfall = parseMarginShortfall(error.details ?? "");
      return shortfall
        ? { ...failure, message: `${failure.message} ${shortfallMessage(shortfall)}` }
        : failure;
    }
    return { ok: true, economics: parseEconomicsPayload(economics) };
  });

export const retireMarketPrice = createServerFn({ method: "POST" })
  .validator(marketPriceVersionInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireAllActions([
      Action.Markets.Configure,
      Action.Prices.Update,
      Action.Costs.View,
    ]);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("market_price_retire", {
      p_price: data.priceId,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível retirar o preço.");
    return { ok: true };
  });

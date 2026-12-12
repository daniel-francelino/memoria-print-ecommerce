import { createServerFn } from "@tanstack/react-start";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { Action } from "@/lib/shared/auth/actions";
import { denied, fail, notFound, type Result } from "@/lib/shared/server-utils";
import {
  CRITERION_CODES,
  type MarketState,
  SELLING_MARKET_STATES,
  type CriterionCode,
  type CriterionStatus,
} from "@/lib/shared/markets/types";
import {
  marketIdSchema,
  saveMarketSchema,
  setMarketCriterionSchema,
  setMarketShippingSwitchSchema,
  setMarketStateSchema,
} from "./schemas";
import type { MarketDetail, MarketListItem } from "./types";

const DONE_STATUSES: readonly string[] = ["met", "not_applicable"];

export const listMarkets = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ markets: MarketListItem[] }>> => {
    const caller = await requireActionServer(Action.Markets.View);
    if (!caller) return denied;

    const [markets, criteria] = await Promise.all([
      caller.supabase
        .from("markets")
        .select("id, country_code, name, state, currency, updated_at")
        .order("name"),
      caller.supabase.from("market_criteria").select("market_id, status"),
    ]);
    const failure = markets.error ?? criteria.error;
    if (failure) return fail(failure, "Não foi possível carregar os mercados.");

    const done = new Map<string, number>();
    for (const item of criteria.data ?? []) {
      if (DONE_STATUSES.includes(item.status)) {
        done.set(item.market_id, (done.get(item.market_id) ?? 0) + 1);
      }
    }
    return {
      ok: true,
      markets: (markets.data ?? []).map((row) => ({
        id: row.id,
        countryCode: row.country_code,
        name: row.name,
        state: row.state as MarketState,
        currency: row.currency,
        updatedAt: row.updated_at,
        criteriaDone: done.get(row.id) ?? 0,
        criteriaTotal: CRITERION_CODES.length,
      })),
    };
  },
);

export const getMarket = createServerFn({ method: "GET" })
  .validator(marketIdSchema)
  .handler(async ({ data }): Promise<Result<{ market: MarketDetail }>> => {
    const caller = await requireActionServer(Action.Markets.View);
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("markets")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar o mercado.");
    if (!row) return notFound("Mercado não encontrado.");

    const [criteria, log, sold] = await Promise.all([
      caller.supabase.from("market_criteria").select("*").eq("market_id", data.id),
      caller.supabase
        .from("market_state_log")
        .select("id, from_state, to_state, reason, actor_kind, created_at")
        .eq("market_id", data.id)
        .order("id", { ascending: false })
        .limit(100),
      caller.supabase
        .from("market_state_log")
        .select("id")
        .eq("market_id", data.id)
        .in("to_state", SELLING_MARKET_STATES)
        .limit(1),
    ]);
    const failure = criteria.error ?? log.error ?? sold.error;
    if (failure) return fail(failure, "Não foi possível carregar o mercado.");

    const order = (code: string) => CRITERION_CODES.indexOf(code as CriterionCode);
    const logRows = log.data ?? [];
    return {
      ok: true,
      market: {
        id: row.id,
        countryCode: row.country_code,
        name: row.name,
        state: row.state as MarketState,
        currency: row.currency,
        defaultLocale: row.default_locale,
        locales: row.locales,
        offers: row.offers,
        taxMode: row.tax_mode,
        dutyMode: row.duty_mode,
        shippingMode: row.shipping_mode,
        shippingMethodChoice: row.shipping_method_choice,
        shippingLiveQuote: row.shipping_live_quote,
        paymentMethods: row.payment_methods,
        notes: row.notes,
        version: row.version,
        everSelling: (sold.data ?? []).length > 0,
        criteria: (criteria.data ?? [])
          .map((item) => ({
            code: item.code as CriterionCode,
            status: item.status as CriterionStatus,
            evidence: item.evidence,
            verifiedAt: item.verified_at,
          }))
          .sort((a, b) => order(a.code) - order(b.code)),
        log: logRows.map((item) => ({
          id: item.id,
          fromState: item.from_state as MarketState | null,
          toState: item.to_state as MarketState,
          reason: item.reason,
          actorKind: item.actor_kind,
          createdAt: item.created_at,
        })),
      },
    };
  });

export const saveMarket = createServerFn({ method: "POST" })
  .validator(saveMarketSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Markets.Configure);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("market_upsert", {
      p_id: data.id,
      p_patch: data.patch,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o mercado.");
    return { ok: true };
  });

export const setMarketCriterion = createServerFn({ method: "POST" })
  .validator(setMarketCriterionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Markets.Configure);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("market_set_criterion", {
      p_market: data.marketId,
      p_code: data.code,
      p_status: data.status,
      p_evidence: data.evidence,
    });
    if (error) return fail(error, "Não foi possível guardar o critério.");
    return { ok: true };
  });

export const setMarketState = createServerFn({ method: "POST" })
  .validator(setMarketStateSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer([Action.Markets.Switch, Action.Shop.Manage]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("market_set_state", {
      p_market: data.marketId,
      p_to: data.to,
      p_reason: data.reason,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível mudar o estado do mercado.");
    return { ok: true };
  });

export const setMarketShippingChoice = createServerFn({ method: "POST" })
  .validator(setMarketShippingSwitchSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Markets.Configure);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("market_shipping_choice_set", {
      p_market: data.marketId,
      p_enabled: data.enabled,
      p_reason: data.reason,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível alterar a escolha do método de envio.");
    return { ok: true };
  });

export const setMarketShippingLiveQuote = createServerFn({ method: "POST" })
  .validator(setMarketShippingSwitchSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Markets.Configure);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("market_shipping_live_set", {
      p_market: data.marketId,
      p_enabled: data.enabled,
      p_reason: data.reason,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível alterar a cotação de envio ao vivo.");
    return { ok: true };
  });

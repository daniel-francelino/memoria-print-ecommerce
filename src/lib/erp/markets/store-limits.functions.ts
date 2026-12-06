import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { marginFloorInput, shopSettingsInput } from "@/lib/shared/shop/schemas";
import type { MarginFloorRow, StoreLimitsState } from "./store-limits-types";

const CAP_KEYS = ["daily_order_cap", "weekly_order_cap_default", "weekly_order_cap_active"];

export const getStoreLimits = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ limits: StoreLimitsState }>> => {
    const caller = await requireActionServer([Action.Shop.View, Action.Shop.Manage]);
    if (!caller) return denied;
    const [settings, usage, floors, markets] = await Promise.all([
      caller.supabase
        .from("shop_settings")
        .select("daily_order_cap, weekly_order_cap_default, weekly_order_cap_active, version")
        .maybeSingle(),
      caller.supabase.rpc("shop_cap_usage"),
      caller.supabase.from("shop_margin_floors").select("currency, min_cents, version"),
      caller.supabase.from("markets").select("currency"),
    ]);
    const failure = settings.error ?? floors.error ?? markets.error;
    if (failure) return fail(failure, "Não foi possível carregar os limites da loja.");
    if (!settings.data) return fail({ message: "setting_invalid" });

    const byCurrency = new Map<string, MarginFloorRow>();
    for (const row of markets.data ?? []) {
      byCurrency.set(row.currency, { currency: row.currency, minCents: null, version: null });
    }
    for (const row of floors.data ?? []) {
      byCurrency.set(row.currency, {
        currency: row.currency,
        minCents: row.min_cents,
        version: row.version,
      });
    }
    const counts = usage.error ? null : (usage.data?.[0] ?? null);

    return {
      ok: true,
      limits: {
        caps: {
          dailyCap: settings.data.daily_order_cap,
          weeklyCap: settings.data.weekly_order_cap_default,
          active: settings.data.weekly_order_cap_active,
          version: settings.data.version,
        },
        usage: counts
          ? {
              orders24h: counts.orders_24h,
              orders7d: counts.orders_7d,
              nextDailyFreeAt: counts.next_daily_free_at,
              nextWeeklyFreeAt: counts.next_weekly_free_at,
            }
          : null,
        floors: [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
      },
    };
  },
);

export const setStoreCaps = createServerFn({ method: "POST" })
  .validator(shopSettingsInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Shop.Manage);
    if (!caller) return denied;
    if (Object.keys(data.patch).some((key) => !CAP_KEYS.includes(key))) return denied;
    const { error } = await caller.supabase.rpc("shop_settings_set", {
      p_patch: data.patch,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar os limites de pedidos.");
    return { ok: true };
  });

export const setMarginFloor = createServerFn({ method: "POST" })
  .validator(marginFloorInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Markets.Configure);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("shop_margin_floor_set", {
      p_currency: data.currency,
      p_cents: data.cents,
      p_reason: data.reason,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o mínimo da loja.");
    return { ok: true };
  });

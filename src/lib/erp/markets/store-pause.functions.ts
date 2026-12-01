import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { storePauseInput } from "@/lib/shared/shop/schemas";
import type { StorePauseState } from "./store-pause-types";

export const getStorePause = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ pause: StorePauseState }>> => {
    const caller = await requireActionServer([Action.Shop.View, Action.Shop.Manage]);
    if (!caller) return denied;
    const [settings, log] = await Promise.all([
      caller.supabase.from("shop_settings").select("store_paused, version").maybeSingle(),
      caller.supabase
        .from("shop_pause_log")
        .select("reason, created_at")
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const failure = settings.error ?? log.error;
    if (failure) return fail(failure, "Não foi possível carregar a pausa da loja.");
    if (!settings.data) return fail({ message: "setting_invalid" });
    return {
      ok: true,
      pause: {
        paused: settings.data.store_paused,
        version: settings.data.version,
        lastReason: log.data?.reason ?? null,
        lastChangedAt: log.data?.created_at ?? null,
      },
    };
  },
);

export const setStorePause = createServerFn({ method: "POST" })
  .validator(storePauseInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Shop.Manage);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("shop_store_pause_set", {
      p_paused: data.paused,
      p_reason: data.reason,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível alterar a pausa da loja.");
    return { ok: true };
  });

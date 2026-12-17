import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { shopSettingsInput } from "@/lib/shared/shop/schemas";
import type { CustomerSwitchesState } from "./customer-switches-types";

const CUSTOMER_SWITCH_KEYS = [
  "customer_cancellation_enabled",
  "customer_invoices_enabled",
  "order_before_payment_enabled",
] as const;

export const getCustomerSwitches = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ switches: CustomerSwitchesState }>> => {
    const caller = await requireActionServer([Action.Shop.View, Action.Shop.Manage]);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("shop_settings")
      .select(
        "customer_cancellation_enabled, customer_invoices_enabled, order_before_payment_enabled, version",
      )
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar as opções do cliente.");
    return {
      ok: true,
      switches: {
        cancellationEnabled: data?.customer_cancellation_enabled === true,
        invoicesEnabled: data?.customer_invoices_enabled === true,
        orderBeforePaymentEnabled: data?.order_before_payment_enabled === true,
        version: data?.version ?? 1,
      },
    };
  },
);

export const setCustomerSwitches = createServerFn({ method: "POST" })
  .validator(shopSettingsInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Shop.Manage);
    if (!caller) return denied;
    const keys = Object.keys(data.patch);
    if (keys.some((key) => !CUSTOMER_SWITCH_KEYS.some((allowed) => allowed === key))) {
      return denied;
    }
    const { error } = await caller.supabase.rpc("shop_settings_set", {
      p_patch: data.patch,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar a opção.");
    return { ok: true };
  });

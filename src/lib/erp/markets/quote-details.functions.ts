import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireAllActions } from "@/lib/erp/pod/guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { variantRefInput } from "./pricing-schemas";
import type { VariantQuoteDetail } from "./pricing-types";

export const listVariantQuoteDetails = createServerFn({ method: "GET" })
  .validator(variantRefInput)
  .handler(async ({ data }): Promise<Result<{ quotes: VariantQuoteDetail[] }>> => {
    const caller = await requireAllActions([Action.Pod.View, Action.Costs.View]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("pod_cost_quotes_current")
      .select(
        "id, provider, country_code, currency, product_cents, shipping_cents, environment, source, shipment_method, eta_min_days, eta_max_days, quoted_at, valid_until",
      )
      .eq("variant_id", data.variantId)
      .order("country_code");
    if (error) return fail(error, "Não foi possível carregar as cotações de custo.");
    return {
      ok: true,
      quotes: (rows ?? []).map((row) => ({
        id: row.id ?? 0,
        provider: row.provider ?? "",
        country: row.country_code ?? "",
        currency: row.currency ?? "",
        productCents: row.product_cents,
        shippingCents: row.shipping_cents,
        environment: row.environment ?? "",
        source: row.source ?? "",
        shipmentMethod: row.shipment_method,
        etaMinDays: row.eta_min_days,
        etaMaxDays: row.eta_max_days,
        quotedAt: row.quoted_at ?? "",
        validUntil: row.valid_until,
      })),
    };
  });

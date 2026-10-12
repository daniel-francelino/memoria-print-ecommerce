import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/auth/server-guards";
import { denied, fail, type Result } from "@/lib/server-utils";
import { getSupabaseAnonClient } from "@/lib/supabase/anon";

import type { OrderPortalLink, PortalResult } from "./portal-types";

const orderRef = z.object({ orderId: z.string().uuid() });
const createSchema = orderRef.extend({ showPrices: z.boolean() });

/** The active link of an order, or `null`. Only people with `orders.share` can read it. */
export const getOrderPortalLink = createServerFn({ method: "POST" })
  .validator(orderRef)
  .handler(async ({ data }): Promise<Result<{ link: OrderPortalLink | null }>> => {
    const caller = await requireActionServer("orders.share");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("order_portal_links")
      .select("id, token, show_prices, created_at, last_accessed_at")
      .eq("order_id", data.orderId)
      .eq("status", "active")
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar o link.");
    return {
      ok: true,
      link: row
        ? {
            id: row.id as string,
            token: row.token as string,
            showPrices: row.show_prices as boolean,
            createdAt: row.created_at as string,
            lastAccessedAt: row.last_accessed_at as string | null,
          }
        : null,
    };
  });

/** Creates the link; an existing one is replaced and its code stops working. */
export const createOrderPortalLink = createServerFn({ method: "POST" })
  .validator(createSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.share");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("create_order_portal_link", {
      p_order: data.orderId,
      p_show_prices: data.showPrices,
    });
    if (error) return fail(error, "Não foi possível criar o link.");
    return { ok: true };
  });

export const revokeOrderPortalLink = createServerFn({ method: "POST" })
  .validator(orderRef)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.share");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("revoke_order_portal_link", {
      p_order: data.orderId,
    });
    if (error) return fail(error, "Não foi possível revogar o link.");
    return { ok: true };
  });

export const setOrderPortalPrices = createServerFn({ method: "POST" })
  .validator(createSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.share");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_order_portal_prices", {
      p_order: data.orderId,
      p_show_prices: data.showPrices,
    });
    if (error) return fail(error, "Não foi possível salvar.");
    return { ok: true };
  });

/**
 * What the customer sees on the page. No session: the database function validates the secret code
 * and returns only what the customer may read.
 */
export const openOrderPortal = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(16).max(128), record: z.boolean().optional() }))
  .handler(async ({ data }): Promise<PortalResult | null> => {
    const { data: raw, error } = await getSupabaseAnonClient().rpc("resolve_order_portal", {
      p_token: data.token,
      p_record: data.record ?? false,
    });
    if (error) {
      console.error("[order-portal] resolve failed:", error.message);
      return null;
    }
    return raw as PortalResult;
  });

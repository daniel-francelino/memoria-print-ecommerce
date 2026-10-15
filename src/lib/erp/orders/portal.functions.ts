import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { getPortalClient, rememberPortalGrant } from "./portal-session";
import type { OrderPortalLink, PortalResult, PortalUnlockResult } from "./portal-types";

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
      .select("id, token, password, show_prices, created_at, last_accessed_at")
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
            password: row.password as string,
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

/** Changes the password of the active link (a new one is generated when none is given). */
export const setOrderPortalPassword = createServerFn({ method: "POST" })
  .validator(orderRef.extend({ password: z.string().trim().max(40).optional() }))
  .handler(async ({ data }): Promise<Result<{ password: string }>> => {
    const caller = await requireActionServer("orders.share");
    if (!caller) return denied;

    const { data: password, error } = await caller.supabase.rpc("set_order_portal_password", {
      p_order: data.orderId,
      p_password: data.password ?? null,
    });
    if (error) return fail(error, "Não foi possível mudar a senha.");
    return { ok: true, password: password as string };
  });

const tokenSchema = z.string().min(16).max(128);

/**
 * What the customer sees on the page. No session: the database function validates the secret code
 * and the password grant of this browser, and returns only what the customer may read. Without the
 * grant the page is told to ask for the password.
 */
export const openOrderPortal = createServerFn({ method: "POST" })
  .validator(z.object({ token: tokenSchema, record: z.boolean().optional() }))
  .handler(async ({ data }): Promise<PortalResult | null> => {
    const client = getPortalClient(data.token);
    const { data: gate, error: gateError } = await client.rpc("portal_gate", {
      p_token: data.token,
    });
    if (gateError) {
      console.error("[order-portal] gate failed:", gateError.message);
      return null;
    }
    const state = (gate as { state: string }).state;
    if (state === "password_required" || state === "locked") {
      return { state } as PortalResult;
    }
    if (state !== "ok") return { state: "unavailable" };

    const { data: raw, error } = await client.rpc("resolve_order_portal", {
      p_token: data.token,
      p_record: data.record ?? false,
    });
    if (error) {
      console.error("[order-portal] resolve failed:", error.message);
      return null;
    }
    return raw as PortalResult;
  });

/** Checks the password the customer typed; a correct one is remembered in this browser. */
export const unlockOrderPortal = createServerFn({ method: "POST" })
  .validator(z.object({ token: tokenSchema, password: z.string().trim().min(1).max(40) }))
  .handler(async ({ data }): Promise<PortalUnlockResult | null> => {
    const { data: raw, error } = await getPortalClient(data.token).rpc("verify_portal_password", {
      p_token: data.token,
      p_password: data.password,
    });
    if (error) {
      console.error("[order-portal] unlock failed:", error.message);
      return null;
    }
    const result = raw as { state: PortalUnlockResult["state"]; grant?: string; seconds?: number };
    if (result.state === "ok" && typeof result.grant === "string") {
      rememberPortalGrant(data.token, result.grant, Number(result.seconds ?? 2592000));
    }
    return { state: result.state };
  });

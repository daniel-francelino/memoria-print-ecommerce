import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/shared/supabase/database.types";
import { getCookie, setCookie } from "@tanstack/react-start/server";

import { supabasePublishableKey, supabaseUrl } from "@/lib/shared/supabase/env";

/**
 * Access to the tracking page of an order. The customer types the password once; the server then keeps
 * the grant the database gave in a cookie of this browser (never readable by the page's scripts) and
 * sends it with every request in the `x-portal-grant` header, which the public functions check before
 * they answer anything.
 */

const GRANT_HEADER = "x-portal-grant";
const cookieName = (token: string) => `op_${token.slice(0, 16)}`;

/** A client with no session whose requests carry the grant of this browser for the order's link. */
export const getPortalClient = (token: string) => {
  const grant = getCookie(cookieName(token));
  return createClient<Database>(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(grant ? { global: { headers: { [GRANT_HEADER]: grant } } } : {}),
  });
};

/** Keeps the grant in this browser for as long as the database says it lasts. */
export const rememberPortalGrant = (token: string, grant: string, seconds: number) => {
  setCookie(cookieName(token), grant, {
    httpOnly: true,
    sameSite: "lax",
    secure: import.meta.env.PROD,
    path: "/",
    maxAge: seconds,
  });
};

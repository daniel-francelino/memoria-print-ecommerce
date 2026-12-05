import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/shared/supabase/database.types";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { supabasePublishableKey, supabaseUrl } from "@/lib/shared/supabase/env";

const GRANT_HEADER = "x-portal-grant";
const cookieName = (token: string) => `op_${token.slice(0, 16)}`;

export const getPortalClient = (token: string) => {
  const grant = getCookie(cookieName(token));
  return createClient<Database>(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(grant ? { global: { headers: { [GRANT_HEADER]: grant } } } : {}),
  });
};

export const rememberPortalGrant = (token: string, grant: string, seconds: number) => {
  setCookie(cookieName(token), grant, {
    httpOnly: true,
    sameSite: "lax",
    secure: import.meta.env.PROD,
    path: "/",
    maxAge: seconds,
  });
};

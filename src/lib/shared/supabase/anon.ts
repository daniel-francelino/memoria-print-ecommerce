import { createClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import { supabasePublishableKey, supabaseUrl } from "./env";

/**
 * A client with no session at all, for people who are not signed in (shared links). It carries no
 * cookies, so a signed-in visitor opening a link is treated like anyone else.
 */
export const getSupabaseAnonClient = () =>
  createClient<Database>(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

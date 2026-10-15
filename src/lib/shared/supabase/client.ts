import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "./database.types";
import { supabasePublishableKey, supabaseUrl } from "./env";

let client: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Browser client. The session lives in cookies, so the server can read it too. */
export const getSupabaseBrowserClient = () => {
  client ??= createBrowserClient<Database>(supabaseUrl, supabasePublishableKey);
  return client;
};

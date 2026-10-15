import { createBrowserClient } from "@supabase/ssr";

import { supabasePublishableKey, supabaseUrl } from "./env";

let client: ReturnType<typeof createBrowserClient> | undefined;

/** Browser client. The session lives in cookies, so the server can read it too. */
export const getSupabaseBrowserClient = () => {
  client ??= createBrowserClient(supabaseUrl, supabasePublishableKey);
  return client;
};

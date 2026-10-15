import { createServerClient } from "@supabase/ssr";
import { getCookies, setCookie } from "@tanstack/react-start/server";

import type { Database } from "./database.types";
import { supabasePublishableKey, supabaseUrl } from "./env";

/** Server client that reads/writes the session in the current request cookies. */
export const getSupabaseServerClient = () =>
  createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => Object.entries(getCookies()).map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        cookies.forEach(({ name, value, options }) => setCookie(name, value, options));
      },
    },
  });

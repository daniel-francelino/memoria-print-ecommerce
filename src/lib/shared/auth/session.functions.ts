import { createServerFn } from "@tanstack/react-start";

import { getSupabaseServerClient } from "@/lib/shared/supabase/server";

import { toUserRole } from "./mappers";
import type { AccountStatus, AuthState } from "./types";

/** Reads the session from cookies, validates it with Supabase and returns the profile, role and actions. */
export const getAuthState = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthState> => {
    const supabase = getSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { user: null, profile: null, actions: [] };

    const { data } = await supabase
      .from("profiles")
      .select("id, name, username, email, status, roles(id, key, name, is_system)")
      .eq("id", user.id)
      .maybeSingle();

    const { data: actions } = await supabase.rpc("my_actions");

    return {
      user: { id: user.id, email: user.email ?? "" },
      profile: data
        ? {
            id: data.id,
            name: data.name,
            username: data.username,
            email: data.email,
            status: data.status,
            role: toUserRole(data.roles),
          }
        : null,
      actions: actions ?? [],
    };
  },
);

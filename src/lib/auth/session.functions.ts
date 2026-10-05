import { createServerFn } from "@tanstack/react-start";

import { getSupabaseServerClient } from "@/lib/supabase/server";

import type { AuthProfile, AuthState } from "./types";

/** Reads the session from cookies, validates it with Supabase and returns the profile (status + role). */
export const getAuthState = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthState> => {
    const supabase = getSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return { user: null, profile: null };

    const { data } = await supabase
      .from("profiles")
      .select("id, name, email, status, role")
      .eq("id", user.id)
      .maybeSingle();

    return {
      user: { id: user.id, email: user.email ?? "" },
      profile: (data as AuthProfile | null) ?? null,
    };
  },
);

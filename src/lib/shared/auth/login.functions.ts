import { createServerFn } from "@tanstack/react-start";
import { getSupabaseServerClient } from "@/lib/shared/supabase/server";
import { loginSchema } from "./schemas";
import { logError } from "@/lib/shared/logger";

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "email_not_confirmed" | "rate_limited" | "unavailable" };

export const signIn = createServerFn({ method: "POST" })
  .validator(loginSchema)
  .handler(async ({ data }): Promise<SignInResult> => {
    try {
      const supabase = getSupabaseServerClient();

      let email = data.identifier;
      if (!email.includes("@")) {
        const { data: resolved, error } = await supabase.rpc("email_for_username", {
          p_username: email,
        });
        if (error) {
          logError("[signIn] username lookup failed:", error.message);
          return { ok: false, reason: "unavailable" };
        }
        if (typeof resolved !== "string" || !resolved) return { ok: false, reason: "invalid" };
        email = resolved;
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password: data.password });
      if (!error) return { ok: true };

      if (error.code === "email_not_confirmed") {
        return { ok: false, reason: "email_not_confirmed" };
      }
      if (error.status === 429) return { ok: false, reason: "rate_limited" };
      if (error.code === "invalid_credentials") return { ok: false, reason: "invalid" };

      logError("[signIn] unexpected auth error:", error.code, error.status, error.message);
      return { ok: false, reason: "unavailable" };
    } catch (error) {
      logError("[signIn] failed:", error);
      return { ok: false, reason: "unavailable" };
    }
  });

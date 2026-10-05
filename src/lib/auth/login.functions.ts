import { createServerFn } from "@tanstack/react-start";

import { getSupabaseServerClient } from "@/lib/supabase/server";

import { loginSchema } from "./schemas";

export type SignInResult =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid" | "email_not_confirmed" | "rate_limited" | "unavailable";
      detail?: string;
    };

/**
 * The technical detail (Supabase error code/message, never credentials) goes to the browser
 * so a failing deployment can be diagnosed without access to the server logs.
 */
const unavailable = (detail: string): SignInResult => ({
  ok: false,
  reason: "unavailable",
  detail,
});

/**
 * Signs in with email or username. The username is resolved to its email on the server,
 * so the email is never sent to the browser; the session is stored in the cookies.
 */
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
          console.error("[signIn] username lookup failed:", error.message);
          return unavailable(`username lookup: ${error.message}`);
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

      console.error("[signIn] unexpected auth error:", error.code, error.status, error.message);
      return unavailable(`auth: ${error.code ?? "?"} / ${error.status ?? "?"} / ${error.message}`);
    } catch (error) {
      console.error("[signIn] failed:", error);
      return unavailable(
        error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      );
    }
  });

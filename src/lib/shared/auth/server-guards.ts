import { getSupabaseServerClient } from "@/lib/shared/supabase/server";

import type { ActionKey } from "./actions";

/**
 * Server-side check that the caller holds one of the actions. Real protection lives in
 * RLS and the database triggers; this only gives clearer errors before touching data.
 * Returns the Supabase client bound to the caller's session, or null when not allowed.
 */
export const requireActionServer = async (action: ActionKey | ActionKey[]) => {
  const supabase = getSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  for (const key of Array.isArray(action) ? action : [action]) {
    const { data } = await supabase.rpc("has_action", { p_action: key });
    if (data === true) return { supabase, userId: user.id };
  }
  return null;
};

/** What `requireActionServer` hands back: the caller's session client and id. */
export type Caller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

/** Server-side check that the caller is an approved account; returns its session client. */
export const requireApprovedServer = async () => {
  const supabase = getSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase.rpc("is_approved");
  if (data !== true) return null;
  return { supabase, userId: user.id };
};

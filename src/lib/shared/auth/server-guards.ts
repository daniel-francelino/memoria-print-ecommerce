import { getSupabaseServerClient } from "@/lib/shared/supabase/server";
import type { ActionKey } from "./actions";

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

export type Caller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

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

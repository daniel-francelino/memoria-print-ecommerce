import { ServiceRpc, serviceRpc } from "@/lib/shared/supabase/service.server";

export const allowed = async (key: string, limit: number, window: string): Promise<boolean> => {
  try {
    const hit = await serviceRpc(ServiceRpc.RateLimitHit, {
      p_key: key,
      p_limit: limit,
      p_window: window,
    });
    return (hit as { allowed?: unknown } | null)?.allowed === true;
  } catch {
    return false;
  }
};

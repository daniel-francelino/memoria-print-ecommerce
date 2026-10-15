import type { Caller } from "@/lib/shared/auth/server-guards";
import { mediaServerStorage } from "@/lib/shared/storage/server";

/**
 * Removes the reference files of a cancelled order from the bucket and then drops their rows, so
 * nothing is left behind. The rows go only after the objects: if the storage fails, they stay (with
 * their keys) and the next attempt picks them up. Never throws: the cancellation already happened.
 * Returns whether everything was cleaned.
 */
export const purgeOrderFiles = async (caller: Caller, orderId: string): Promise<boolean> => {
  try {
    const { data: order } = await caller.supabase
      .from("orders")
      .select("status")
      .eq("id", orderId)
      .maybeSingle();
    // A cancellation with deliveries already made ends as "completed": its files stay.
    if (order?.["status"] !== "cancelled") return true;

    const [files, sessions] = await Promise.all([
      caller.supabase
        .from("order_attachments")
        .select("storage_key, thumb_key, display_key")
        .eq("order_id", orderId),
      caller.supabase
        .from("order_attachment_uploads")
        .select("storage_key, thumb_key, display_key")
        .eq("order_id", orderId),
    ]);
    if (files.error || sessions.error) return false;

    const keys = [...(files.data ?? []), ...(sessions.data ?? [])].flatMap((row) => [
      row["storage_key"] as string | null,
      row["thumb_key"] as string | null,
      row["display_key"] as string | null,
    ]);
    if (keys.length > 0) {
      const removed = await mediaServerStorage(caller).remove(keys);
      if (!removed.ok) return false;
    }

    const { error } = await caller.supabase.rpc("purge_order_files", { p_order: orderId });
    return !error;
  } catch (error) {
    console.error("[order-files] purge failed:", error);
    return false;
  }
};

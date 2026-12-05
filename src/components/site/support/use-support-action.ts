import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { QueryKey } from "@/lib/shared/query-keys";
import type { Failure } from "@/lib/shared/server-utils";
import { SupportText } from "./support-texts";

type Outcome = { ok: true } | Failure;

const CONFLICT_CODE = "conflict";

export function useSupportAction() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [QueryKey.SupportAdminTicket] }),
      queryClient.invalidateQueries({ queryKey: [QueryKey.SupportAdminList] }),
      queryClient.invalidateQueries({ queryKey: [QueryKey.SupportAdminCounts] }),
      queryClient.invalidateQueries({ queryKey: [QueryKey.SupportOpenCount] }),
      router.invalidate(),
    ]);
  };

  const refreshOnConflict = async (code: string) => {
    if (code === CONFLICT_CODE) await refresh();
  };

  async function run<R extends Outcome>(
    action: () => Promise<R>,
    success: string,
    onFailure?: () => Promise<void>,
  ): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.code === CONFLICT_CODE ? SupportText.Conflict : result.message);
        await onFailure?.();
        await refreshOnConflict(result.code);
        return false;
      }
      toast.success(success);
      await refresh();
      return true;
    } catch {
      toast.error(SupportText.NetworkFailure);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, run };
}

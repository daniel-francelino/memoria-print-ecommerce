import { useRef, useState } from "react";
import { toast } from "sonner";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

const NETWORK_FAILURE =
  "Não foi possível concluir a ação. Verifique sua conexão e tente novamente.";

export function useServerAction() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function run<R extends Outcome>(
    action: () => Promise<R>,
    options: {
      success: string | ((result: Extract<R, { ok: true }>) => string);
      failure?: string;
      after?: () => void | Promise<void>;
    },
  ) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(
        typeof options.success === "function"
          ? options.success(result as Extract<R, { ok: true }>)
          : options.success,
      );
      await options.after?.();
      return true;
    } catch {
      toast.error(options.failure ?? NETWORK_FAILURE);
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { busy, run };
}

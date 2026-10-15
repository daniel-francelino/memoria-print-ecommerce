import { useRouter } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { Failure } from "@/lib/shared/server-utils";

export type Outcome = { ok: true } | Failure;

/** Runs a server action, shows its message on failure and refreshes the order on success. */
export function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<Outcome>, success?: string) {
    if (busy) return false;
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    if (success) toast.success(success);
    await router.invalidate();
    return true;
  }

  return { busy, run };
}

/** Title of a section card: the icon sits before the text and is decorative. */
export function PanelTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <h2 className="flex items-center gap-2 heading-card text-foreground">
      <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      {children}
    </h2>
  );
}

import { useRouter } from "@tanstack/react-router";
import { RotateCw } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { Button } from "@/components/shared/ui/button";

/**
 * Failure of a screen that loads through the route `loader`: says what went wrong and lets the
 * person try again (reloads the route) instead of leaving them at a dead end.
 */
export function LoaderError({ title, message }: { title: string; message?: string | undefined }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      await router.invalidate();
    } finally {
      setBusy(false);
    }
  }

  return (
    <EmptyState
      title={title}
      {...(message ? { description: message } : {})}
      action={
        <Button type="button" variant="outline" disabled={busy} onClick={() => void retry()}>
          <RotateCw aria-hidden />
          {busy ? "Tentando…" : "Tentar novamente"}
        </Button>
      }
    />
  );
}

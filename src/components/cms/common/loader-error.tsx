import { useRouter } from "@tanstack/react-router";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { Button } from "@/components/shared/ui/button";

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
        <Button type="button" variant="outline" loading={busy} onClick={() => void retry()}>
          <RotateCw aria-hidden />
          Tentar novamente
        </Button>
      }
    />
  );
}

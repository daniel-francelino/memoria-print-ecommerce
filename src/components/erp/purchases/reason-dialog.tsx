import { ArrowLeft, Ban } from "lucide-react";
import { useState, type ReactNode } from "react";

import { FormError } from "@/components/shared/admin/auth-shell";
import { TextAreaField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";

/** Asks for a reason (at least 3 characters) before something that cannot be undone silently. */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Resolves to an error message, or `null` when it worked (the dialog then closes). */
  onSubmit: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (reason.trim().length < 3) {
      setError("Indique o motivo.");
      return;
    }
    setBusy(true);
    const failure = await onSubmit(reason.trim());
    setBusy(false);
    if (failure) {
      setError(failure);
      return;
    }
    setReason("");
    setError(null);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Ban className="size-5 text-muted-foreground" aria-hidden="true" />
            {title}
          </DialogTitle>
          <DialogDescription asChild>
            <div>{description}</div>
          </DialogDescription>
        </DialogHeader>
        <TextAreaField
          id="reason-text"
          label="Motivo"
          rows={3}
          maxLength={300}
          value={reason}
          disabled={busy}
          onValueChange={setReason}
        />
        <FormError message={error} />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
            <Ban aria-hidden="true" />
            {busy ? "Processando…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

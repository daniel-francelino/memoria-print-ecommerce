import { ArrowLeft, Check, type LucideIcon } from "lucide-react";
import type { FormEvent, ReactNode } from "react";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";

/**
 * The dialog of an action with a form (docs/admin-layout-and-standards.md, «Padrão de um
 * diálogo»; docs/auditoria-componentes-reutilizaveis.md, R3): title with an icon, a short
 * description, the fields as `children`, and a footer with «Voltar» and the main action, which
 * shows its progress. It does not close while `busy`. `ReasonDialog` is built on it.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  icon: Icon,
  description,
  children,
  busy = false,
  submitLabel,
  loadingLabel,
  submitIcon: SubmitIcon = Check,
  destructive = false,
  submitDisabled = false,
  onSubmit,
  size,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  icon: LucideIcon;
  description?: ReactNode;
  children?: ReactNode;
  busy?: boolean;
  submitLabel: string;
  loadingLabel?: string;
  submitIcon?: LucideIcon;
  destructive?: boolean;
  submitDisabled?: boolean;
  onSubmit: () => void | Promise<void>;
  /** Extra classes for the dialog box (width). */
  size?: string;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) void onSubmit();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent {...(size ? { className: size } : {})}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
            {title}
          </DialogTitle>
          {description ? (
            <DialogDescription asChild>
              <div>{description}</div>
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {children}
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
            <Button
              type="submit"
              variant={destructive ? "destructive" : "default"}
              disabled={submitDisabled}
              loading={busy}
              {...(loadingLabel ? { loadingLabel } : {})}
            >
              <SubmitIcon aria-hidden="true" />
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

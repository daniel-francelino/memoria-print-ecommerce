import { XCircle } from "lucide-react";
import { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/shared/ui/alert-dialog";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { cn } from "@/lib/shared/utils";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { closeSupportTicket } from "@/lib/site/shop/support/support.functions";
import { supportFailureMessage } from "@/lib/site/shop/support/support-view";

export function SupportCloseButton({
  number,
  onClosed,
  onFailed,
}: {
  number: number;
  onClosed: () => void;
  onFailed: (message: string) => void;
}) {
  const texts = useShopTexts().support;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const close = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const result = await closeSupportTicket({ data: { number } });
      if (result.ok) onClosed();
      else onFailed(supportFailureMessage(texts, result.reason));
    } catch {
      onFailed(texts.errors.generic);
    } finally {
      running.current = false;
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => setOpen(true)}
        className={cn(shopSecondaryButtonClass, shopButtonContentClass)}
      >
        <XCircle className={shopButtonIconClass} aria-hidden />
        {busy ? texts.closing : texts.closeButton}
      </button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{texts.closeTitle}</AlertDialogTitle>
            <AlertDialogDescription>{texts.closeBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{texts.closeCancel}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void close();
              }}
            >
              {texts.closeConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

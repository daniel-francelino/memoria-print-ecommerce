import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlert, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shopInlineLinkClass, shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/shared/ui/alert-dialog";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  cancelAccountOrder,
  getAccountCancelState,
} from "@/lib/site/shop/account/account-cancel.functions";
import {
  AccountCancelKind,
  AccountCancelRefundState,
} from "@/lib/site/shop/account/account-cancel-types";
import { cn } from "@/lib/shared/utils";

export function OrderCancel({ number }: { number: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().cancellation;
  const queryClient = useQueryClient();
  const running = useRef(false);
  const statusRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<AccountCancelKind | null>(null);
  const state = useQuery({
    queryKey: [QueryKey.AccountOrderCancel, number],
    queryFn: () => getAccountCancelState({ data: { number } }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (kind !== null) statusRef.current?.focus();
  }, [kind]);

  const run = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const result = await cancelAccountOrder({ data: { number } });
      setKind(result.kind);
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountOrder, number] });
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountOrderCancel, number] });
    } catch {
      setKind(AccountCancelKind.Failed);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const eligible = state.data?.eligible === true;
  const serverPending = state.data?.refundState === AccountCancelRefundState.Pending;
  const previousFailed =
    kind === null && eligible && state.data?.refundState === AccountCancelRefundState.Failed;
  const shownKind = kind ?? (serverPending ? AccountCancelKind.Verifying : null);
  if (!eligible && shownKind === null) return null;
  const showMessage = shownKind !== null || previousFailed;
  const showButton = eligible && !serverPending && kind !== AccountCancelKind.Verifying;
  const isError = shownKind === AccountCancelKind.Failed;
  const Icon = isError ? CircleAlert : Info;
  const message = {
    [AccountCancelKind.Cancelled]: texts.cancelled,
    [AccountCancelKind.Verifying]: texts.verifying,
    [AccountCancelKind.NotEligible]: texts.notEligible,
    [AccountCancelKind.Failed]: texts.failed,
  };

  return (
    <div className="mt-2 flex flex-col items-start gap-2 border-t border-borda pt-4">
      {showButton ? (
        <>
          <p className="text-sm text-tinta-suave">{texts.quietHeading}</p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button type="button" disabled={busy} aria-busy={busy} className={shopMutedLinkClass}>
                {busy ? texts.working : texts.button}
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{texts.dialogTitle}</AlertDialogTitle>
                <AlertDialogDescription>{texts.dialogBody}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{texts.keep}</AlertDialogCancel>
                <AlertDialogAction onClick={() => void run()}>{texts.confirm}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
      <div
        ref={statusRef}
        tabIndex={-1}
        role={isError ? "alert" : "status"}
        className={cn(
          "text-sm outline-none",
          showMessage ? "min-h-6" : "sr-only",
          isError ? "text-terracota-escura" : "text-tinta",
        )}
      >
        {previousFailed ? (
          <p className="flex items-start gap-2">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {texts.previousFailed}{" "}
              <Link
                to="/$lang/account/support/new"
                params={{ lang }}
                search={{ order: number }}
                className={shopInlineLinkClass}
              >
                {texts.previousFailedHelp}
              </Link>
            </span>
          </p>
        ) : shownKind ? (
          <p className="flex items-start gap-2">
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {message[shownKind]}
              {shownKind === AccountCancelKind.NotEligible ? (
                <>
                  {" "}
                  <Link
                    to="/$lang/account/support/new"
                    params={{ lang }}
                    search={{ order: number }}
                    className={shopInlineLinkClass}
                  >
                    {texts.notEligibleHelp}
                  </Link>
                </>
              ) : null}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

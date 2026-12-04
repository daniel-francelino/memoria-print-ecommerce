import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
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
import { AccountCancelKind } from "@/lib/site/shop/account/account-cancel-types";

export function OrderCancel({ number }: { number: string }) {
  const texts = useShopTexts().cancellation;
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<AccountCancelKind | null>(null);
  const state = useQuery({
    queryKey: [QueryKey.AccountOrderCancel, number],
    queryFn: () => getAccountCancelState({ data: { number } }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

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

  const message = {
    [AccountCancelKind.Cancelled]: texts.cancelled,
    [AccountCancelKind.Verifying]: texts.verifying,
    [AccountCancelKind.NotEligible]: texts.notEligible,
    [AccountCancelKind.Failed]: texts.failed,
  };
  const eligible = state.data?.eligible === true;
  if (!eligible && kind === null) return null;

  return (
    <div className="flex flex-col items-start gap-2">
      {eligible ? (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button type="button" disabled={busy} className={shopSecondaryButtonClass}>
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
      ) : null}
      {kind ? (
        <AccountMessage
          message={message[kind]}
          kind={
            kind === AccountCancelKind.Cancelled
              ? AccountMessageKind.Info
              : AccountMessageKind.Error
          }
        />
      ) : null}
    </div>
  );
}

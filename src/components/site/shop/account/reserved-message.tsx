import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";

export function ReservedMessage({
  message,
  kind = AccountMessageKind.Info,
}: {
  message: string | null | undefined;
  kind?: AccountMessageKind;
}) {
  return (
    <div className="min-h-6">
      <AccountMessage message={message} kind={kind} />
    </div>
  );
}

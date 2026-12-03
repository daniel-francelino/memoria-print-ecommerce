import { useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account/account-message";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { startGoogleAuth } from "@/lib/site/shop/account/account-google.functions";
import { GOOGLE_SIGN_IN_INTENT } from "@/lib/site/shop/account/account-auth-flow";
import { cn } from "@/lib/shared/utils";

export function GoogleButton() {
  const texts = useShopTexts().account;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await startGoogleAuth({ data: { intent: GOOGLE_SIGN_IN_INTENT } });
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setError(texts.error.oauth);
    } catch {
      setError(texts.error.oauth);
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void start()}
        disabled={busy}
        className={cn(shopSecondaryButtonClass, "w-full")}
      >
        {busy ? texts.busy : texts.method.google}
      </button>
      <AccountMessage message={error} kind={AccountMessageKind.Error} className="min-h-0" />
    </div>
  );
}

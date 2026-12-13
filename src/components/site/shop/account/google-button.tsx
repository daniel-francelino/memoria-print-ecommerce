import { useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { startGoogleAuth } from "@/lib/site/shop/account/account-google.functions";
import {
  GOOGLE_SIGN_IN_INTENT,
  searchWithReturnTo,
} from "@/lib/site/shop/account/account-auth-flow";
import { rememberLanguage } from "@/lib/shared/language";
import { cn } from "@/lib/shared/utils";

export function GoogleIcon({ className }: { className?: string | undefined }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("size-5 shrink-0", className)}
      aria-hidden
      focusable="false"
    >
      <path
        className="fill-google-red"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        className="fill-google-blue"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        className="fill-google-yellow"
        d="M10.53 28.59A14.5 14.5 0 0 1 9.5 24c0-1.59.28-3.14.76-4.59l-7.98-6.19A23.99 23.99 0 0 0 0 24c0 3.77.9 7.35 2.56 10.78l7.97-6.19z"
      />
      <path
        className="fill-google-green"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function GoogleButton({ returnTo }: { returnTo?: string | undefined }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      rememberLanguage(lang);
      const result = await startGoogleAuth({
        data: { intent: GOOGLE_SIGN_IN_INTENT, ...searchWithReturnTo(returnTo) },
      });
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
        className={cn(shopSecondaryButtonClass, "flex w-full items-center justify-center gap-3")}
      >
        <GoogleIcon />
        {busy ? texts.busy : texts.method.google}
      </button>
      <AccountMessage message={error} kind={AccountMessageKind.Error} className="min-h-0" />
    </div>
  );
}

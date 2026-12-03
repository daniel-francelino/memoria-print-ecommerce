import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account/account-message";
import { requestCodeFor } from "@/components/site/shop/account/email-code-request";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import { AccountCodeFlow, searchWithReturnTo } from "@/lib/site/shop/account/account-auth-flow";
import { writeFlowEmail } from "@/lib/site/shop/account/account-flow-storage";
import { cn } from "@/lib/shared/utils";

export function ForgotPasswordForm({ returnTo }: { returnTo: string | undefined }) {
  const texts = useShopTexts().account;
  const language = useShopLanguage();
  const navigate = useNavigate();
  const { busy, error, run } = useAccountRun();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const ok = await requestCodeFor(email, AccountCodeFlow.Reset, language);
      if (!ok) return texts.state.body.generic;
      writeFlowEmail(email);
      setSent(true);
      return null;
    });
  };

  const enterCode = () =>
    void navigate({
      to: "/account/sign-in/code",
      search: { purpose: AccountCodeFlow.Reset, ...searchWithReturnTo(returnTo) },
    });

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <AccountMessage message={texts.sent} />
        <button type="button" onClick={enterCode} className={cn(siteButtonClass("md"), "w-full")}>
          {texts.submit}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <CheckoutField
        name="email"
        label={texts.email}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
      />
      <button type="submit" disabled={busy} className={cn(siteButtonClass("md"), "w-full")}>
        {busy ? texts.busy : texts.submit}
      </button>
      <AccountMessage message={error} kind={AccountMessageKind.Error} />
    </form>
  );
}

import { useEffect, useState, type FormEvent } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account/account-message";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { requestCodeFor } from "@/components/site/shop/account/email-code-request";
import { useFinishSignIn } from "@/components/site/shop/account/use-finish-sign-in";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { CodeEntry } from "@/components/site/shop/code-entry";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  AccountCodeFlow,
  RESEND_COOLDOWN_SECONDS,
  destinationAfterVerify,
  maskEmail,
} from "@/lib/site/shop/account/account-auth-flow";
import {
  clearFlowEmail,
  readFlowEmail,
  writeFlowEmail,
} from "@/lib/site/shop/account/account-flow-storage";
import {
  ACCOUNT_CODE_DEFAULT_TTL_MINUTES,
  ACCOUNT_GENERIC_MESSAGE,
} from "@/lib/site/shop/account/account-types";
import { verifyAccountCode } from "@/lib/site/shop/account/account.functions";
import { cn } from "@/lib/shared/utils";

const CODE_FIELD_NAME = "account-code";
const CODE_FIELD_ID = `checkout-${CODE_FIELD_NAME}`;
const TICK_MS = 1000;

export function CodeStep({
  purpose,
  returnTo,
}: {
  purpose: AccountCodeFlow;
  returnTo: string | undefined;
}) {
  const texts = useShopTexts().account;
  const language = useShopLanguage();
  const { busy, error, setError, run } = useAccountRun();
  const finishSignIn = useFinishSignIn();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    setEmail(readFlowEmail());
    setReady(true);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((current) => current - 1), TICK_MS);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const title = texts.code.title[purpose];

  if (!ready) return <AccountShell heading={title}>{null}</AccountShell>;

  const requestFor = (address: string) =>
    run(async () => {
      const sent = await requestCodeFor(address, purpose, language);
      if (!sent) return texts.state.body.generic;
      writeFlowEmail(address);
      setEmail(address.trim());
      setCode("");
      setNotice(texts.sent);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      return null;
    });

  const verify = () => {
    if (!email) return;
    void run(async () => {
      setNotice(null);
      const outcome = await verifyAccountCode({ data: { email, code, purpose } });
      if (outcome.ok) {
        clearFlowEmail();
        await finishSignIn(destinationAfterVerify(purpose, outcome.next, returnTo));
        return null;
      }
      setCode("");
      window.setTimeout(() => document.getElementById(CODE_FIELD_ID)?.focus(), 0);
      return outcome.message === ACCOUNT_GENERIC_MESSAGE
        ? texts.state.body.generic
        : texts.code.invalid;
    });
  };

  const useAnotherEmail = () => {
    clearFlowEmail();
    setEmail(null);
    setDraft("");
    setCode("");
    setNotice(null);
    setError(null);
  };

  if (!email) {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      void requestFor(draft);
    };
    return (
      <AccountShell
        heading={title}
        lead={purpose === AccountCodeFlow.Reset ? texts.lead.forgot : texts.lead.signIn}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <CheckoutField
            name="email"
            label={texts.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            required
          />
          <button type="submit" disabled={busy} className={cn(siteButtonClass("md"), "w-full")}>
            {busy ? texts.busy : texts.method.code}
          </button>
          <AccountMessage message={error} kind={AccountMessageKind.Error} />
        </form>
      </AccountShell>
    );
  }

  const canResend = cooldown <= 0 && !busy;

  return (
    <AccountShell
      heading={title}
      lead={texts.code.help(maskEmail(email), ACCOUNT_CODE_DEFAULT_TTL_MINUTES)}
    >
      <CodeEntry
        name={CODE_FIELD_NAME}
        label={texts.code.label}
        submitLabel={busy ? texts.busy : texts.code.confirm}
        value={code}
        onChange={setCode}
        onSubmit={verify}
        busy={busy}
        error={error ?? undefined}
        autoFocus
      >
        <AccountMessage message={notice} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => void requestFor(email)}
            disabled={!canResend}
            className={cn(shopSecondaryButtonClass, "w-full sm:w-auto")}
          >
            {cooldown > 0 ? texts.code.resendIn(cooldown) : texts.code.resend}
          </button>
          <button
            type="button"
            onClick={useAnotherEmail}
            className={cn(shopSecondaryButtonClass, "w-full sm:w-auto")}
          >
            {texts.code.another}
          </button>
        </div>
      </CodeEntry>
    </AccountShell>
  );
}

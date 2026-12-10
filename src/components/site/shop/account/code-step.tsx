import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Mail, RotateCw } from "lucide-react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { requestCodeFor } from "@/components/site/shop/account/email-code-request";
import { useFinishSignIn } from "@/components/site/shop/account/use-finish-sign-in";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { CodeEntry } from "@/components/site/shop/code-entry";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopCodeActionsClass,
  shopCodePlaceholderClass,
  shopGhostButtonClass,
  shopSecondaryButtonClass,
  shopSkeletonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  AccountCodeFlow,
  RESEND_COOLDOWN_SECONDS,
  destinationAfterStepUp,
  destinationAfterVerify,
  maskEmail,
  shouldRequestStepUp,
} from "@/lib/site/shop/account/account-auth-flow";
import {
  clearAccountFlowStorage,
  clearFlowEmail,
  clearNewsletterChoice,
  clearStepUpRequestedAt,
  readFlowEmail,
  readNewsletterChoice,
  readStepUpRequestedAt,
  writeFlowEmail,
  writeStepUpRequestedAt,
} from "@/lib/site/shop/account/account-flow-storage";
import {
  ACCOUNT_CODE_DEFAULT_TTL_MINUTES,
  ACCOUNT_GENERIC_MESSAGE,
} from "@/lib/site/shop/account/account-types";
import { applySignUpNewsletterChoice } from "@/lib/site/shop/account/account-newsletter-choice";
import { setAccountNewsletter } from "@/lib/site/newsletter/newsletter.functions";
import {
  requestStepUp,
  verifyAccountCode,
  verifyStepUp,
} from "@/lib/site/shop/account/account.functions";
import { cn } from "@/lib/shared/utils";

const CODE_FIELD_NAME = "account-code";
const CODE_FIELD_ID = `checkout-${CODE_FIELD_NAME}`;
const TICK_MS = 1000;

export function CodeStep({
  purpose,
  returnTo,
  signUp,
  stepUpEmail,
}: {
  purpose: AccountCodeFlow;
  returnTo: string | undefined;
  signUp: boolean;
  stepUpEmail: string | null;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const language = useShopLanguage();
  const { busy, error, setError, run } = useAccountRun();
  const finishSignIn = useFinishSignIn();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState<string | null>(stepUpEmail);
  const stepUpRequested = useRef(false);
  const refocusCode = useRef(false);
  const [draft, setDraft] = useState("");
  const [code, setCode] = useState("");
  const sentText = stepUpEmail ? texts.stepUpSent(maskEmail(stepUpEmail)) : texts.sent;
  const [notice, setNotice] = useState<string | null>(stepUpEmail ? sentText : null);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (!stepUpEmail) setEmail(readFlowEmail());
    setReady(true);
  }, [stepUpEmail]);

  useEffect(() => {
    if (!stepUpEmail || stepUpRequested.current) return;
    stepUpRequested.current = true;
    if (!shouldRequestStepUp(readStepUpRequestedAt(), Date.now())) return;
    writeStepUpRequestedAt(Date.now());
    void requestStepUp({ data: {} })
      .then((outcome) => {
        if (outcome.ok) return;
        clearStepUpRequestedAt();
        setNotice(null);
        setError(texts.state.body.generic);
      })
      .catch(() => {
        clearStepUpRequestedAt();
        setNotice(null);
        setError(texts.state.body.generic);
      });
  }, [stepUpEmail, setError, texts.state.body.generic]);

  useEffect(() => {
    if (busy || !refocusCode.current) return;
    refocusCode.current = false;
    const field = document.getElementById(CODE_FIELD_ID);
    if (field instanceof HTMLInputElement) {
      field.focus();
      field.select();
    }
  }, [busy]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((current) => current - 1), TICK_MS);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const leadOf = signUp
    ? texts.lead.signUp
    : purpose === AccountCodeFlow.Reset
      ? texts.lead.forgot
      : texts.lead.signIn;
  const title = signUp ? texts.code.title.signUp : texts.code.title[purpose];

  if (!ready) {
    return (
      <AccountShell heading={title}>
        <div className={shopCodePlaceholderClass} aria-hidden="true">
          <div className={cn(shopSkeletonClass, "h-4 w-24")} />
          <div className={cn(shopSkeletonClass, "h-11 w-full")} />
          <div className={cn(shopSkeletonClass, "h-12 w-full rounded-full")} />
          <div className={cn(shopSkeletonClass, "h-11 w-full rounded-full")} />
        </div>
      </AccountShell>
    );
  }

  const requestFor = (address: string) =>
    run(async () => {
      const sent = stepUpEmail
        ? (await requestStepUp({ data: {} })).ok
        : await requestCodeFor(address, purpose, language);
      if (!sent) return texts.state.body.generic;
      if (stepUpEmail) writeStepUpRequestedAt(Date.now());
      else writeFlowEmail(address);
      setEmail(address.trim());
      setCode("");
      setNotice(sentText);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      return null;
    });

  const confirmStepUp = async (): Promise<string | null> => {
    const outcome = await verifyStepUp({ data: { code } });
    if (!outcome.ok) return outcome.message;
    clearStepUpRequestedAt();
    await finishSignIn(destinationAfterStepUp(lang, returnTo));
    return null;
  };

  const confirmLogin = async (address: string): Promise<string | null> => {
    const outcome = await verifyAccountCode({ data: { email: address, code, purpose } });
    if (!outcome.ok) return outcome.message;
    if (purpose === AccountCodeFlow.Login || signUp) {
      await applySignUpNewsletterChoice({
        readChoice: () => readNewsletterChoice(address),
        clearChoice: clearNewsletterChoice,
        setNewsletter: (on) => setAccountNewsletter({ data: { on } }),
      });
    }
    clearAccountFlowStorage();
    await finishSignIn(destinationAfterVerify(lang, purpose, outcome.next, returnTo, signUp));
    return null;
  };

  const verify = () => {
    if (!email) return;
    void run(async () => {
      setNotice(null);
      const failure = await (stepUpEmail ? confirmStepUp() : confirmLogin(email));
      if (failure === null) return null;
      refocusCode.current = true;
      return failure === ACCOUNT_GENERIC_MESSAGE ? texts.state.body.generic : texts.code.invalid;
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
      <AccountShell heading={title} lead={leadOf}>
        <form method="post" onSubmit={submit} aria-busy={busy} className="flex flex-col gap-4">
          <FieldGroup
            legend={texts.method.code}
            hideLegend
            disabled={busy}
            bodyClassName="flex flex-col gap-4"
          >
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
            <button
              type="submit"
              disabled={busy}
              className={cn(siteButtonClass("md", shopButtonContentClass), "w-full")}
            >
              {busy ? <BusySpinner /> : <Mail className={shopButtonIconClass} aria-hidden />}
              {busy ? texts.busy : texts.method.code}
            </button>
            <AccountMessage message={error} kind={AccountMessageKind.Error} />
          </FieldGroup>
        </form>
      </AccountShell>
    );
  }

  const canResend = cooldown <= 0 && !busy;
  const resendAnnouncement = cooldown <= 0 ? texts.code.resendReady : null;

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
        <AccountMessage message={resendAnnouncement} className="sr-only" />
        <div className={shopCodeActionsClass}>
          <button
            type="button"
            onClick={() => void requestFor(email)}
            disabled={!canResend}
            className={cn(
              shopSecondaryButtonClass,
              "w-full gap-2 sm:w-auto",
              "disabled:opacity-100 disabled:text-tinta-suave",
            )}
          >
            <RotateCw className={shopButtonIconClass} aria-hidden />
            {cooldown > 0 ? texts.code.resendIn(cooldown) : texts.code.resend}
          </button>
          {stepUpEmail ? null : (
            <button
              type="button"
              onClick={useAnotherEmail}
              className={cn(shopGhostButtonClass, "w-full gap-2 sm:w-auto")}
            >
              <ArrowLeft className={shopButtonIconClass} aria-hidden />
              {texts.code.another}
            </button>
          )}
        </div>
      </CodeEntry>
    </AccountShell>
  );
}

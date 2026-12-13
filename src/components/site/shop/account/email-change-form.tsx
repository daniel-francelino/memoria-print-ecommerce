import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { ArrowLeft, RotateCw, Send } from "lucide-react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessageKind } from "@/components/site/shop/account-message";
import { ReservedMessage } from "@/components/site/shop/account/reserved-message";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { CodeEntry } from "@/components/site/shop/code-entry";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import {
  confirmEmailChange,
  requestEmailChange,
} from "@/lib/site/shop/account/account-security.functions";
import {
  ACCOUNT_GENERIC_MESSAGE,
  AccountActionReason,
} from "@/lib/site/shop/account/account-types";

const NEW_EMAIL_FIELD = "new-email";
const CODE_FIELD = "email-change-code";

const EmailChangeStep = { Address: "address", Code: "code", Done: "done" } as const;
type EmailChangeStep = (typeof EmailChangeStep)[keyof typeof EmailChangeStep];

export function EmailChangeForm() {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const copy = texts.emailChange;
  const language = useShopLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { busy, error, setError, run } = useAccountRun();
  const [step, setStep] = useState<EmailChangeStep>(EmailChangeStep.Address);
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const goStepUp = () =>
    router.navigate({
      href: stepUpHref(lang, accountPath(lang, AccountRoute.Settings, AccountRoute.Email)),
    });

  const request = (target: string) =>
    run(async () => {
      setNotice(null);
      const result = await requestEmailChange({
        data: { newEmail: target.trim(), locale: language },
      });
      if (!result.ok && result.reason === AccountActionReason.StepUpRequired) {
        await goStepUp();
        return null;
      }
      if (!result.ok) return texts.state.body.generic;
      setAddress(target.trim());
      setCode("");
      setNotice(copy.sent);
      setStep(EmailChangeStep.Code);
      return null;
    });

  const confirm = () =>
    run(async () => {
      setNotice(null);
      const result = await confirmEmailChange({ data: { newEmail: address, code } });
      if (result.ok) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
        setStep(EmailChangeStep.Done);
        return null;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        await goStepUp();
        return null;
      }
      return result.message === ACCOUNT_GENERIC_MESSAGE ? texts.state.body.generic : copy.invalid;
    });

  const submitAddress = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void request(address);
  };

  const chooseAnotherAddress = () => {
    setStep(EmailChangeStep.Address);
    setCode("");
    setNotice(null);
    setError(null);
  };

  if (step === EmailChangeStep.Done) {
    return (
      <AccountShell heading={copy.doneHeading} lead={copy.done} width={AccountShellWidth.Auth}>
        <a
          href={accountPath(lang, AccountRoute.Settings)}
          className={cn(siteButtonClass("md", shopButtonContentClass), "self-start")}
        >
          <ArrowLeft className={shopButtonIconClass} aria-hidden />
          {copy.back}
        </a>
      </AccountShell>
    );
  }

  if (step === EmailChangeStep.Code) {
    return (
      <AccountShell
        heading={copy.heading}
        lead={copy.codeHelp(address)}
        width={AccountShellWidth.Auth}
      >
        <CodeEntry
          name={CODE_FIELD}
          label={texts.code.label}
          submitLabel={busy ? texts.busy : copy.confirm}
          value={code}
          onChange={setCode}
          onSubmit={() => void confirm()}
          busy={busy}
          error={error ?? undefined}
          autoFocus
        >
          <ReservedMessage message={notice} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={busy}
              onClick={() => void request(address)}
              className={cn(shopSecondaryButtonClass, "w-full gap-2 sm:w-auto")}
            >
              <RotateCw className={shopButtonIconClass} aria-hidden />
              {copy.resend}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={chooseAnotherAddress}
              className={cn(shopSecondaryButtonClass, "w-full gap-2 sm:w-auto")}
            >
              <ArrowLeft className={shopButtonIconClass} aria-hidden />
              {copy.another}
            </button>
          </div>
        </CodeEntry>
      </AccountShell>
    );
  }

  return (
    <AccountShell heading={copy.heading} lead={copy.lead} width={AccountShellWidth.Auth}>
      <p className="text-sm text-tinta-suave">{copy.warning}</p>
      <form method="post" onSubmit={submitAddress} aria-busy={busy} className="flex flex-col gap-4">
        <FieldGroup
          legend={copy.heading}
          hideLegend
          disabled={busy}
          bodyClassName="flex flex-col gap-4"
        >
          <CheckoutField
            name={NEW_EMAIL_FIELD}
            label={copy.newEmail}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            required
          />
          <ReservedMessage message={error} kind={AccountMessageKind.Error} />
          <button
            type="submit"
            disabled={busy}
            className={cn(siteButtonClass("md", shopButtonContentClass), "w-full")}
          >
            {busy ? <BusySpinner /> : <Send className={shopButtonIconClass} aria-hidden />}
            {busy ? texts.busy : copy.send}
          </button>
        </FieldGroup>
      </form>
      <a href={accountPath(lang, AccountRoute.Settings)} className={cn(shopLinkClass, "gap-2")}>
        <ArrowLeft className={shopButtonIconClass} aria-hidden />
        {copy.back}
      </a>
    </AccountShell>
  );
}

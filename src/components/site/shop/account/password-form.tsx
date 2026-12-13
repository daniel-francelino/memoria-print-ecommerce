import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowRight, KeyRound } from "lucide-react";
import { cn } from "@/lib/shared/utils";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { useBusyFocusReturn } from "@/components/site/shop/use-busy-focus-return";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { PasswordField } from "@/components/site/shop/account/password-field";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { siteButtonClass } from "@/lib/site/button-class";
import { setAccountPassword } from "@/lib/site/shop/account/account.functions";
import {
  PASSWORD_SAVED_PARAM,
  PasswordFieldIssue,
  checkNewPassword,
  passwordIssueOfMessage,
  stepUpHref,
} from "@/lib/site/shop/account/account-area";
import {
  destinationAfterSignUpPassword,
  passwordStepHref,
} from "@/lib/site/shop/account/account-auth-flow";
import { accountRootPath } from "@/lib/shared/content/store-paths";
import { AccountActionReason } from "@/lib/site/shop/account/account-types";

const SAVED_VALUE = "1";
const NEW_PASSWORD_NAME = "new-password";
const CONFIRM_PASSWORD_NAME = "confirm-password";
const fieldIdOf = (name: string) => `account-${name}`;

export function PasswordForm({
  canSkip,
  signUp = false,
  returnTo,
}: {
  canSkip: boolean;
  signUp?: boolean;
  returnTo?: string | undefined;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const hintId = useId();
  const errorId = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [issue, setIssue] = useState<PasswordFieldIssue | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useBusyFocusReturn(busy);

  const issueText: Record<PasswordFieldIssue, string> = {
    [PasswordFieldIssue.Short]: texts.policy.short,
    [PasswordFieldIssue.Common]: texts.policy.common,
    [PasswordFieldIssue.Email]: texts.policy.email,
    [PasswordFieldIssue.Mismatch]: texts.policy.mismatch,
  };
  const confirmIssue = issue === PasswordFieldIssue.Mismatch;
  const issueMessage = issue ? issueText[issue] : null;

  useEffect(() => {
    if (!issue) return;
    const name = issue === PasswordFieldIssue.Mismatch ? CONFIRM_PASSWORD_NAME : NEW_PASSWORD_NAME;
    document.getElementById(fieldIdOf(name))?.focus();
  }, [issue, attempt]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const local = checkNewPassword(password, confirm);
    setAttempt((current) => current + 1);
    setIssue(local);
    setFailed(false);
    if (local) return;
    setBusy(true);
    try {
      const result = await setAccountPassword({ data: { newPassword: password } });
      if (result.ok) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
        await router.navigate({
          href: signUp
            ? destinationAfterSignUpPassword(lang, returnTo)
            : `${accountRootPath(lang)}?${PASSWORD_SAVED_PARAM}=${SAVED_VALUE}`,
        });
        return;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        await router.navigate({ href: stepUpHref(lang, passwordStepHref(lang, returnTo, signUp)) });
        return;
      }
      const serverIssue =
        result.reason === AccountActionReason.Policy
          ? passwordIssueOfMessage(result.message)
          : null;
      setAttempt((current) => current + 1);
      setIssue(serverIssue);
      setFailed(serverIssue === null);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <form method="post" onSubmit={submit} aria-busy={busy} className="flex flex-col gap-4">
      <FieldGroup
        legend={texts.newPassword}
        hideLegend
        disabled={busy}
        bodyClassName="flex flex-col gap-4"
      >
        <PasswordField
          name={NEW_PASSWORD_NAME}
          label={texts.newPassword}
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          invalid={issue !== null && !confirmIssue}
          errorId={errorId}
          aria-describedby={hintId}
        />
        <p id={hintId} className="-mt-2 text-sm text-tinta-suave">
          {texts.policy.hint}
        </p>
        <PasswordField
          name={CONFIRM_PASSWORD_NAME}
          label={texts.confirmPassword}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          invalid={confirmIssue}
          errorId={errorId}
        />
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="submit"
            disabled={busy}
            className={siteButtonClass("md", shopButtonContentClass)}
          >
            {busy ? <BusySpinner /> : <KeyRound className={shopButtonIconClass} aria-hidden />}
            {busy ? texts.busy : texts.submit}
          </button>
          {canSkip ? (
            <a href={accountRootPath(lang)} className={cn(shopSecondaryButtonClass, "gap-2")}>
              {texts.skip}
              <ArrowRight className={shopButtonIconClass} aria-hidden />
            </a>
          ) : null}
        </div>
        <AccountMessage
          id={errorId}
          message={issueMessage ?? (failed ? texts.state.body.generic : null)}
          kind={AccountMessageKind.Error}
        />
      </FieldGroup>
    </form>
  );
}

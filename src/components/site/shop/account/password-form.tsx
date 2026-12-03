import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { PasswordField } from "@/components/site/shop/account/password-field";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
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
import { ACCOUNT_PATH, ACCOUNT_RESET_PASSWORD_PATH } from "@/lib/site/shop/account/account-paths";
import { AccountActionReason } from "@/lib/site/shop/account/account-types";

const SAVED_VALUE = "1";

export function PasswordForm({ canSkip }: { canSkip: boolean }) {
  const texts = useShopTexts().account;
  const hintId = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [issue, setIssue] = useState<PasswordFieldIssue | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const issueText: Record<PasswordFieldIssue, string> = {
    [PasswordFieldIssue.Short]: texts.policy.short,
    [PasswordFieldIssue.Common]: texts.policy.common,
    [PasswordFieldIssue.Email]: texts.policy.email,
    [PasswordFieldIssue.Mismatch]: texts.policy.mismatch,
  };
  const confirmIssue = issue === PasswordFieldIssue.Mismatch;
  const newError = issue && !confirmIssue ? issueText[issue] : undefined;
  const confirmError = confirmIssue ? issueText[PasswordFieldIssue.Mismatch] : undefined;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const local = checkNewPassword(password, confirm);
    setIssue(local);
    setFailed(false);
    if (local) return;
    setBusy(true);
    try {
      const result = await setAccountPassword({ data: { newPassword: password } });
      if (result.ok) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
        await router.navigate({ href: `${ACCOUNT_PATH}?${PASSWORD_SAVED_PARAM}=${SAVED_VALUE}` });
        return;
      }
      if (result.reason === AccountActionReason.StepUpRequired) {
        await router.navigate({ href: stepUpHref(ACCOUNT_RESET_PASSWORD_PATH) });
        return;
      }
      const serverIssue =
        result.reason === AccountActionReason.Policy
          ? passwordIssueOfMessage(result.message)
          : null;
      setIssue(serverIssue);
      setFailed(serverIssue === null);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  return (
    <form method="post" onSubmit={submit} className="flex flex-col gap-4">
      <p id={hintId} className="text-sm text-tinta-suave">
        {texts.policy.hint}
      </p>
      <PasswordField
        name="new-password"
        label={texts.newPassword}
        autoComplete="new-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        error={newError}
        aria-describedby={hintId}
      />
      <PasswordField
        name="confirm-password"
        label={texts.confirmPassword}
        autoComplete="new-password"
        required
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        error={confirmError}
      />
      <AccountMessage
        message={failed ? texts.state.body.generic : null}
        kind={AccountMessageKind.Error}
      />
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="submit" disabled={busy} className={siteButtonClass("md")}>
          {busy ? texts.busy : texts.submit}
        </button>
        {canSkip ? (
          <a href={ACCOUNT_PATH} className={shopSecondaryButtonClass}>
            {texts.skip}
          </a>
        ) : null}
      </div>
    </form>
  );
}

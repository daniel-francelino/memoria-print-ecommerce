import { useState } from "react";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { useFinishSignIn } from "@/components/site/shop/account/use-finish-sign-in";
import { CodeEntry } from "@/components/site/shop/code-entry";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { getGoogleLinkPending } from "@/lib/site/shop/account/account-google-link.functions";
import { verifyGoogleLinkCode } from "@/lib/site/shop/account/account-google.functions";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import { linkedHref } from "@/lib/site/shop/account/account-settings";
import { ACCOUNT_GENERIC_MESSAGE } from "@/lib/site/shop/account/account-types";

const CODE_FIELD_NAME = "link-code";
const CODE_FIELD_ID = `checkout-${CODE_FIELD_NAME}`;

export function LinkGoogleForm({ maskedEmail }: { maskedEmail: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const { busy, error, run } = useAccountRun();
  const finishSignIn = useFinishSignIn();
  const [code, setCode] = useState("");
  const [expired, setExpired] = useState(false);

  if (expired) return <AccountState kind={AccountStateKind.Expired} />;

  const focusField = () => {
    window.setTimeout(() => {
      const field = document.getElementById(CODE_FIELD_ID);
      if (field instanceof HTMLInputElement) {
        field.focus();
        field.select();
      }
    }, 0);
  };

  const verify = () =>
    run(async () => {
      const outcome = await verifyGoogleLinkCode({ data: { code } });
      if (outcome.ok) {
        await finishSignIn(outcome.next || linkedHref(lang));
        return null;
      }
      const pending = await getGoogleLinkPending().catch(() => null);
      if (pending && !pending.pending) {
        setExpired(true);
        return null;
      }
      focusField();
      return outcome.message === ACCOUNT_GENERIC_MESSAGE
        ? texts.state.body.generic
        : texts.code.invalid;
    });

  return (
    <AccountShell heading={texts.linkGoogle.heading} lead={texts.linkGoogle.lead(maskedEmail)}>
      <CodeEntry
        name={CODE_FIELD_NAME}
        label={texts.code.label}
        submitLabel={busy ? texts.busy : texts.code.confirm}
        value={code}
        onChange={setCode}
        onSubmit={() => void verify()}
        busy={busy}
        error={error ?? undefined}
        autoFocus
      >
        <a href={accountPath(lang, AccountRoute.SignIn)} className={shopMutedLinkClass}>
          {texts.state.backToSignIn}
        </a>
      </CodeEntry>
    </AccountShell>
  );
}

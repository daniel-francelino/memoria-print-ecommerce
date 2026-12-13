import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { LogIn, Mail } from "lucide-react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { BusySpinner } from "@/components/site/shop/busy-spinner";
import { requestCodeFor } from "@/components/site/shop/account/email-code-request";
import { GoogleButton } from "@/components/site/shop/account/google-button";
import { PasswordField } from "@/components/site/shop/account/password-field";
import { useFinishSignIn } from "@/components/site/shop/account/use-finish-sign-in";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopMutedLinkClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  AccountCodeFlow,
  isEmailAddress,
  searchWithReturnTo,
} from "@/lib/site/shop/account/account-auth-flow";
import {
  clearFlowEmail,
  readFlowEmail,
  writeFlowEmail,
} from "@/lib/site/shop/account/account-flow-storage";
import { accountRootPath } from "@/lib/shared/content/store-paths";
import { resolveReturnTo } from "@/lib/site/shop/account/account-paths";
import { signInWithPassword } from "@/lib/site/shop/account/account.functions";
import { cn } from "@/lib/shared/utils";

const PASSWORD_FIELD_ID = "account-password";
const EMAIL_FIELD_ID = "checkout-email";

export function PasswordSignInForm({
  returnTo,
  googleAvailable = false,
  notice,
}: {
  returnTo: string | undefined;
  googleAvailable?: boolean;
  notice?: string | undefined;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const language = useShopLanguage();
  const navigate = useNavigate();
  const { busy, error, run } = useAccountRun();
  const finishSignIn = useFinishSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);
  const refocusPassword = useRef(false);
  const search = searchWithReturnTo(returnTo);

  useEffect(() => {
    const stored = readFlowEmail();
    if (stored) setEmail(stored);
    clearFlowEmail();
  }, []);

  useEffect(() => {
    if (busy || !refocusPassword.current) return;
    refocusPassword.current = false;
    document.getElementById(PASSWORD_FIELD_ID)?.focus();
  }, [busy]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFailed(false);
    void run(async () => {
      const outcome = await signInWithPassword({ data: { email: email.trim(), password } });
      if (outcome.ok) {
        clearFlowEmail();
        await finishSignIn(resolveReturnTo(returnTo, accountRootPath(lang)));
        return null;
      }
      setPassword("");
      setFailed(true);
      refocusPassword.current = true;
      return null;
    });
  };

  const sendCode = () => {
    if (!isEmailAddress(email)) {
      document.getElementById(EMAIL_FIELD_ID)?.focus();
      return;
    }
    void run(async () => {
      const sent = await requestCodeFor(email, AccountCodeFlow.Login, language);
      if (!sent) return texts.state.body.generic;
      writeFlowEmail(email);
      await navigate({
        to: "/$lang/account/sign-in/code",
        params: { lang },
        search: { purpose: AccountCodeFlow.Login, ...search },
      });
      return null;
    });
  };

  return (
    <form method="post" onSubmit={submit} aria-busy={busy} className="flex flex-col gap-4">
      <FieldGroup
        legend={texts.method.password}
        hideLegend
        disabled={busy}
        bodyClassName="flex flex-col gap-4"
      >
        <CheckoutField
          name="email"
          label={texts.email}
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <PasswordField
          name="password"
          label={texts.password.label}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <button
          type="submit"
          disabled={busy}
          className={cn(siteButtonClass("md", shopButtonContentClass), "w-full")}
        >
          {busy ? <BusySpinner /> : <LogIn className={shopButtonIconClass} aria-hidden />}
          {busy ? texts.busy : texts.method.password}
        </button>
        <AccountMessage
          message={failed ? texts.password.invalid : (error ?? notice)}
          kind={AccountMessageKind.Error}
        />
        {failed ? (
          <button
            type="button"
            onClick={sendCode}
            disabled={busy}
            className={cn(shopSecondaryButtonClass, "w-full gap-2")}
          >
            <Mail className={shopButtonIconClass} aria-hidden />
            {texts.password.useCode}
          </button>
        ) : null}
        {googleAvailable ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 text-sm text-tinta-suave">
              <span className="h-px flex-1 bg-borda" aria-hidden />
              <span>{texts.method.or}</span>
              <span className="h-px flex-1 bg-borda" aria-hidden />
            </div>
            <GoogleButton returnTo={returnTo} />
          </div>
        ) : null}
      </FieldGroup>
      <nav className="flex flex-col items-start">
        <Link
          to="/$lang/account/forgot-password"
          params={{ lang }}
          search={search}
          onClick={() => writeFlowEmail(email)}
          className={shopMutedLinkClass}
        >
          {texts.password.forgot}
        </Link>
        <Link
          to="/$lang/account/sign-up"
          params={{ lang }}
          search={search}
          className={shopMutedLinkClass}
        >
          {texts.link.signUp}
        </Link>
      </nav>
    </form>
  );
}

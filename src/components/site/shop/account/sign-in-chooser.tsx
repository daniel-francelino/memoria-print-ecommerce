import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { GoogleButton } from "@/components/site/shop/account/google-button";
import { NewsletterConsentField } from "@/components/site/shop/account/newsletter-consent-field";
import { requestCodeFor } from "@/components/site/shop/account/email-code-request";
import { useAccountRun } from "@/components/site/shop/account/use-account-run";
import { CheckoutField } from "@/components/site/shop/checkout-field";
import { LegalLink } from "@/components/site/shop/legal-link";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopMutedLinkClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  writeFlowEmail,
  writeNewsletterChoice,
} from "@/lib/site/shop/account/account-flow-storage";
import { AccountCodeFlow, searchWithReturnTo } from "@/lib/site/shop/account/account-auth-flow";
import { LegalPage } from "@/lib/shared/legal-paths";
import { cn } from "@/lib/shared/utils";

export const SignInChooserMode = { SignIn: "signIn", SignUp: "signUp" } as const;
export type SignInChooserMode = (typeof SignInChooserMode)[keyof typeof SignInChooserMode];

export function SignInChooser({
  mode,
  returnTo,
  googleAvailable,
  notice,
}: {
  mode: SignInChooserMode;
  returnTo: string | undefined;
  googleAvailable: boolean;
  notice?: string | undefined;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
  const language = useShopLanguage();
  const navigate = useNavigate();
  const { busy, error, run } = useAccountRun();
  const [email, setEmail] = useState("");
  const [newsletter, setNewsletter] = useState(false);
  const isSignUp = mode === SignInChooserMode.SignUp;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const purpose = isSignUp ? AccountCodeFlow.Reset : AccountCodeFlow.Login;
      const sent = await requestCodeFor(email, purpose, language);
      if (!sent) return texts.state.body.generic;
      writeFlowEmail(email);
      writeNewsletterChoice(email, isSignUp && newsletter);
      await navigate({
        to: "/$lang/account/sign-in/code",
        params: { lang },
        search: {
          purpose,
          ...(isSignUp ? { signUp: true as const } : {}),
          ...searchWithReturnTo(returnTo),
        },
      });
      return null;
    });
  };

  const rememberEmail = () => writeFlowEmail(email);
  const search = searchWithReturnTo(returnTo);

  return (
    <div className="flex flex-col gap-6">
      <AccountMessage message={notice} kind={AccountMessageKind.Error} className="min-h-0" />
      <form method="post" onSubmit={submit} className="flex flex-col gap-4">
        <CheckoutField
          name="email"
          label={texts.email}
          type="email"
          inputMode="email"
          autoComplete={isSignUp ? "email" : "username"}
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        {isSignUp ? (
          <NewsletterConsentField checked={newsletter} onCheckedChange={setNewsletter} />
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className={cn(siteButtonClass("md", shopButtonContentClass), "w-full")}
        >
          <Mail className={shopButtonIconClass} aria-hidden />
          {busy ? texts.busy : texts.method.code}
        </button>
        {isSignUp ? (
          <p className="text-sm text-tinta-suave">
            {texts.terms.lead}
            <LegalLink page={LegalPage.Terms}>{texts.terms.terms}</LegalLink>
            {texts.terms.join}
            <LegalLink page={LegalPage.Privacy}>{texts.terms.privacy}</LegalLink>
            {texts.terms.end}
          </p>
        ) : null}
        {error ? <AccountMessage message={error} kind={AccountMessageKind.Error} /> : null}
      </form>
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
      <nav className="flex flex-col items-start">
        {isSignUp ? (
          <Link
            to="/$lang/account/sign-in"
            params={{ lang }}
            search={search}
            className={shopMutedLinkClass}
          >
            {texts.link.hasAccount}
          </Link>
        ) : (
          <>
            <Link
              to="/$lang/account/sign-in/password"
              params={{ lang }}
              search={search}
              onClick={rememberEmail}
              className={shopMutedLinkClass}
            >
              {texts.link.usePassword}
            </Link>
            <Link
              to="/$lang/account/forgot-password"
              params={{ lang }}
              search={search}
              onClick={rememberEmail}
              className={shopMutedLinkClass}
            >
              {texts.link.forgot}
            </Link>
            <Link
              to="/$lang/account/sign-up"
              params={{ lang }}
              search={search}
              className={shopMutedLinkClass}
            >
              {texts.link.signUp}
            </Link>
          </>
        )}
      </nav>
    </div>
  );
}

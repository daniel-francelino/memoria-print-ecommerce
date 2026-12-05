import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useAccountSignedIn } from "@/components/site/shop/use-favorites";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  ACCOUNT_SIGN_IN_PATH,
  ACCOUNT_SIGN_UP_PATH,
  accountHref,
} from "@/lib/site/shop/account/account-paths";

export function ClaimCta() {
  const texts = useShopTexts().claim;
  const signedIn = useAccountSignedIn();
  if (signedIn !== false) return null;
  return (
    <section className="flex flex-col items-start gap-2 border-t border-borda pt-4">
      <h2 className="font-display text-xl text-tinta">{texts.heading}</h2>
      <p className="text-sm text-tinta-suave">{texts.body}</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <a href={accountHref(ACCOUNT_SIGN_UP_PATH)} className={siteButtonClass("md")}>
          {texts.signUp}
        </a>
        <a href={accountHref(ACCOUNT_SIGN_IN_PATH)} className={shopLinkClass}>
          {texts.signIn}
        </a>
      </div>
    </section>
  );
}

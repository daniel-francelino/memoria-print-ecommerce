import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useAccountSignedIn } from "@/components/site/shop/use-favorites";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { siteButtonClass } from "@/lib/site/button-class";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";

export function ClaimCta() {
  const lang = useShopLanguage();
  const texts = useShopTexts().claim;
  const signedIn = useAccountSignedIn();
  if (signedIn !== false) return null;
  return (
    <section className="flex flex-col items-start gap-2 border-t border-borda pt-4">
      <h2 className="font-display text-xl text-tinta">{texts.heading}</h2>
      <p className="text-sm text-tinta-suave">{texts.body}</p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <a href={accountPath(lang, AccountRoute.SignUp)} className={siteButtonClass("md")}>
          {texts.signUp}
        </a>
        <a href={accountPath(lang, AccountRoute.SignIn)} className={shopLinkClass}>
          {texts.signIn}
        </a>
      </div>
    </section>
  );
}

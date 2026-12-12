import { ConsentFooterButton } from "@/components/site/consent/consent-footer-button";
import { LegalLink } from "@/components/site/shop/legal-link";
import { shopFooterLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { LegalPage } from "@/lib/shared/legal-paths";

export function ShopFooterLegal() {
  const texts = useShopTexts().footer;
  return (
    <nav aria-label={texts.legalNav}>
      <ul className="flex flex-wrap justify-center gap-x-5 gap-y-3">
        <li>
          <LegalLink page={LegalPage.Terms} className={shopFooterLinkClass}>
            {texts.terms}
          </LegalLink>
        </li>
        <li>
          <LegalLink page={LegalPage.Privacy} className={shopFooterLinkClass}>
            {texts.privacy}
          </LegalLink>
        </li>
        <li className="empty:hidden">
          <ConsentFooterButton />
        </li>
      </ul>
    </nav>
  );
}

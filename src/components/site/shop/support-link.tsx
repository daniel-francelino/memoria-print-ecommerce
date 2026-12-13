import { Link } from "@tanstack/react-router";
import { shopLinkClass, shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useAccountSignedIn } from "@/components/site/shop/use-favorites";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { EMAIL_ADDRESS, mailtoUrl } from "@/lib/shared/contact";
import { supportOrderSubject } from "@/lib/site/shop/support/support-view";

export function SupportLink({ orderNumber }: { orderNumber?: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().support;
  const signedIn = useAccountSignedIn();
  const subject = orderNumber ? supportOrderSubject(texts, orderNumber) : texts.generalSubject;
  if (!signedIn) {
    return (
      <a href={mailtoUrl(subject)} className={shopLinkClass}>
        {texts.link}
      </a>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-4">
      <Link
        to="/$lang/account/support/new"
        params={{ lang }}
        {...(orderNumber ? { search: { order: orderNumber } } : {})}
        className={shopLinkClass}
      >
        {texts.link}
      </Link>
      <a href={mailtoUrl(subject)} className={shopMutedLinkClass}>
        {texts.emailFallback} {EMAIL_ADDRESS}
      </a>
    </span>
  );
}

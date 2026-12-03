import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { mailtoUrl } from "@/lib/shared/contact";

const ORDER_NUMBER_TOKEN = "{number}";

export function SupportLink({ orderNumber }: { orderNumber?: string }) {
  const texts = useShopTexts().support;
  const subject = orderNumber
    ? texts.orderSubject.replace(ORDER_NUMBER_TOKEN, orderNumber)
    : texts.generalSubject;
  return (
    <a href={mailtoUrl(subject)} className={shopLinkClass}>
      {texts.link}
    </a>
  );
}

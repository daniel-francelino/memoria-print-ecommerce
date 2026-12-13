import { useConsentControls } from "@/components/site/consent/consent-context";
import { shopFooterLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";

export function ConsentFooterButton() {
  const texts = useShopTexts().consent;
  const controls = useConsentControls();
  if (!controls?.enabled) return null;
  return (
    <button
      type="button"
      ref={controls.triggerRef}
      onClick={controls.reopen}
      className={shopFooterLinkClass}
    >
      {texts.footerLink}
    </button>
  );
}

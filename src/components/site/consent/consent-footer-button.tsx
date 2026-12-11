import { useConsentControls } from "@/components/site/consent/consent-context";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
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
      className={shopMutedLinkClass}
    >
      {texts.footerLink}
    </button>
  );
}

export function ConsentFooterStrip() {
  const controls = useConsentControls();
  if (!controls?.enabled) return null;
  return (
    <div className="border-t border-borda bg-areia px-6 py-2">
      <div className="mx-auto max-w-6xl">
        <ConsentFooterButton />
      </div>
    </div>
  );
}

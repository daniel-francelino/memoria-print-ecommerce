import { useEffect } from "react";
import { ShoppingBag } from "lucide-react";
import { LegalLink } from "@/components/site/shop/legal-link";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { LegalPage } from "@/lib/shared/legal-paths";
import { noteCheckoutGate } from "@/lib/site/shop/checkout-gate.functions";
import { isCheckoutReturnTo } from "@/lib/site/shop/account/account-paths";
import { markCheckoutGate } from "@/lib/site/shop/account/checkout-gate-flag";

export function CheckoutGateBanner({ returnTo }: { returnTo: string | undefined }) {
  const texts = useShopTexts();
  const gate = texts.checkoutGate;
  const terms = texts.account.terms;
  const gated = isCheckoutReturnTo(returnTo);
  useEffect(() => {
    if (gated && markCheckoutGate()) void noteCheckoutGate().catch(() => undefined);
  }, [gated]);
  if (!gated) return null;
  return (
    <div
      role="status"
      className="flex gap-3 rounded-xl border border-borda bg-areia p-4 text-sm text-tinta-suave"
    >
      <ShoppingBag className="mt-0.5 size-5 shrink-0 text-tinta" aria-hidden />
      <div className="flex min-w-0 flex-col gap-2">
        <p className="font-medium text-tinta">{gate.heading}</p>
        <p>{gate.lead}</p>
        <p className="text-xs">{gate.bagKept}</p>
        <p className="text-xs">
          {gate.termsNote}
          <LegalLink page={LegalPage.Terms}>{terms.terms}</LegalLink>
          {terms.join}
          <LegalLink page={LegalPage.Privacy}>{terms.privacy}</LegalLink>
          {terms.end}
        </p>
      </div>
    </div>
  );
}

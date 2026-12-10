import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { createFileRoute } from "@tanstack/react-router";
import { ClaimCta } from "@/components/site/shop/claim-cta";
import { PaymentNotice } from "@/components/site/shop/payment-notice";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useAccountSignedIn } from "@/components/site/shop/use-favorites";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { AccountRoute, accountPath, trackPath } from "@/lib/shared/content/store-paths";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/thanks")({
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).thanks.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: ThanksPage,
});

function ThanksPage() {
  const catalogHref = useCollectionIndexPath();
  const language = useShopLanguage();
  const texts = useShopTexts().thanks;
  const signedIn = useAccountSignedIn();
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <PaymentNotice title={texts.heading} lead={texts.lead} note={texts.note} />
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {signedIn ? (
          <a href={accountPath(language, AccountRoute.Orders)} className={shopLinkClass}>
            {texts.accountOrders}
          </a>
        ) : null}
        <a href={trackPath(language)} className={shopLinkClass}>
          {texts.track}
        </a>
        <a href={catalogHref} className={shopLinkClass}>
          {texts.catalog}
        </a>
      </div>
      <ClaimCta />
    </div>
  );
}

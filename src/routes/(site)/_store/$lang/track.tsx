import { createFileRoute } from "@tanstack/react-router";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { TrackForm } from "@/components/site/shop/track-form";
import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { requestTrackingCode, verifyTrackingCode } from "@/lib/site/shop/tracking.functions";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/track")({
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).track.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: TrackPage,
});

function TrackPage() {
  const language = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.track;
  const claimTexts = shopTexts.claim;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <h1 className="font-display text-3xl text-tinta">{texts.heading}</h1>
      <p className="text-tinta-suave">{texts.lead}</p>
      <TrackForm
        onRequest={(input) => requestTrackingCode({ data: input })}
        onVerify={(input) => verifyTrackingCode({ data: input })}
      />
      <a href={accountPath(language, AccountRoute.SignIn)} className={shopLinkClass}>
        {claimTexts.signIn}
      </a>
    </div>
  );
}

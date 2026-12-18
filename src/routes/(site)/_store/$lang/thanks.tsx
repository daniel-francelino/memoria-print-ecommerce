import { createFileRoute } from "@tanstack/react-router";
import { CheckoutReturn } from "@/components/site/shop/checkout-return";
import { CHECKOUT_PARAM } from "@/lib/site/shop/shop-paths";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/(site)/_store/$lang/thanks")({
  validateSearch: (search: Record<string, unknown>): { checkout?: string } => {
    const value = search[CHECKOUT_PARAM];
    return typeof value === "string" && UUID_PATTERN.test(value) ? { checkout: value } : {};
  },
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).thanks.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: ThanksPage,
});

function ThanksPage() {
  const { checkout } = Route.useSearch();
  return <CheckoutReturn checkoutId={checkout ?? null} />;
}

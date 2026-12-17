import { createFileRoute } from "@tanstack/react-router";
import { CheckoutReturn } from "@/components/site/shop/checkout-return";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/thanks")({
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).thanks.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: CheckoutReturn,
});

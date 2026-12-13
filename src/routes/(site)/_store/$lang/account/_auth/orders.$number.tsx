import { createFileRoute } from "@tanstack/react-router";
import { OrderDetail } from "@/components/site/shop/account/order-detail";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/orders/$number")({
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.orderDetail },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: OrderPage,
});

function OrderPage() {
  const { number } = Route.useParams();
  return <OrderDetail number={number} />;
}

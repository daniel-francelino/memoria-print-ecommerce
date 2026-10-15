import { useState } from "react";

import { SaleCartPanel } from "@/components/erp/sales/sale-cart-panel";
import { SaleCatalog } from "@/components/erp/sales/sale-catalog";
import { SaleChannelCard } from "@/components/erp/sales/sale-channel-card";
import { useSaleCart } from "@/hooks/erp/sales/use-sale-cart";
import { useSaleChannel } from "@/hooks/erp/sales/use-sale-channel";
import { useSaleCheckout } from "@/hooks/erp/sales/use-sale-checkout";
import type { ChannelOption } from "@/lib/erp/sales/types";

/**
 * Counter / fair sale: search, tap to add, split payment, confirm. The catalog on the left, the
 * cart and checkout on the right.
 */
export function SalePos({
  channels,
  fairContext,
}: {
  channels: ChannelOption[];
  /** Selling at a fair edition: only what is on the stand can be sold, and the sale is attached to it. */
  fairContext?: { id: string; name: string } | undefined;
}) {
  const channel = useSaleChannel(channels, Boolean(fairContext));
  const cart = useSaleCart();
  const [search, setSearch] = useState("");
  const checkout = useSaleCheckout({
    cart,
    channel,
    fairContext,
    onSold: () => setSearch(""),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
      <section className="space-y-4">
        <SaleChannelCard channels={channels} channel={channel} fairContext={fairContext} />
        <SaleCatalog
          fairId={fairContext?.id}
          search={search}
          onSearchChange={setSearch}
          inCart={cart.inCart}
          onAdd={(variant) => {
            checkout.dismissLastSale();
            cart.add(variant);
          }}
        />
      </section>
      <SaleCartPanel cart={cart} checkout={checkout} />
    </div>
  );
}

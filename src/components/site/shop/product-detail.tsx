import { useState } from "react";
import { AddToCartButton, type AddOutcome } from "@/components/site/shop/add-to-cart-button";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { ProductPlaceholder } from "@/components/site/shop/product-placeholder";
import { VariantPicker } from "@/components/site/shop/variant-picker";
import type { ProductVariant } from "@/lib/site/shop/catalog-types";

const leadTimeLabel = (days: number) => `Produzido sob encomenda, em cerca de ${days} dias.`;

export function ProductDetail({
  name,
  description,
  variants,
  currency,
  onAdd,
}: {
  name: string;
  description: string | null;
  variants: ProductVariant[];
  currency: string;
  onAdd: (variantId: string, quantity: number) => Promise<AddOutcome>;
}) {
  const [picked, setPicked] = useState(variants[0]?.id ?? "");
  const selected = variants.find((variant) => variant.id === picked) ?? variants[0];
  if (!selected) return null;

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <ProductPlaceholder />
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-3xl text-tinta">{name}</h1>
        {description ? <p className="text-tinta-suave">{description}</p> : null}
        <PriceDisplay cents={selected.priceCents} currency={currency} />
        {selected.leadTimeDays ? (
          <p className="text-sm text-tinta-suave">{leadTimeLabel(selected.leadTimeDays)}</p>
        ) : null}
        <VariantPicker
          variants={variants}
          currency={currency}
          value={selected.id}
          onChange={setPicked}
        />
        <AddToCartButton key={selected.id} onAdd={(quantity) => onAdd(selected.id, quantity)} />
      </div>
    </div>
  );
}

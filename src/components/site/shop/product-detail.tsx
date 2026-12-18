import { useState } from "react";
import { useClientEvent, useViewEvent } from "@/components/site/consent/use-client-event";
import { AddToCartButton, type AddOutcome } from "@/components/site/shop/add-to-cart-button";
import { FavoriteButton } from "@/components/site/shop/favorite-button";
import { FavoriteCount } from "@/components/site/shop/favorite-count";
import { PreviousPrice, PreviousPriceLabel } from "@/components/site/shop/previous-price";
import {
  LearnMoreDialog,
  ProductComparison,
  ProductDetailsBlock,
} from "@/components/site/shop/product-blocks";
import { ProductDescription } from "@/components/site/shop/product-description";
import { ProductReviews } from "@/components/site/shop/product-reviews";
import { ProductGallery } from "@/components/site/shop/product-gallery";
import { QuantityStepper } from "@/components/site/shop/quantity-stepper";
import { shopStickyTopClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { VariantPicker } from "@/components/site/shop/variant-picker";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import type { JsonValue } from "@/lib/shared/content/types";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import type {
  ProductVariant,
  ShopContentBlocks,
  ShopImage,
  ShopRichBlock,
} from "@/lib/site/shop/catalog-types";
import { validPreviousPrice } from "@/lib/site/shop/previous-price";

export function ProductDetail({
  productId,
  name,
  description,
  images,
  variants,
  currency,
  contentBlocks,
  onAdd,
  sizeGuide = null,
}: {
  productId: string;
  name: string;
  description: JsonValue | null | undefined;
  images: ShopImage[];
  variants: ProductVariant[];
  currency: string;
  contentBlocks?: ShopContentBlocks | null | undefined;
  onAdd: (variantId: string, quantity: number) => Promise<AddOutcome>;
  sizeGuide?: ShopRichBlock | null;
}) {
  const texts = useShopTexts();
  const trackEvent = useClientEvent();
  useViewEvent(ClientEvent.ProductView, productId);
  const [picked, setPicked] = useState(variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const selected = variants.find((variant) => variant.id === picked) ?? variants[0];
  if (!selected) return null;
  const hasPrevious = validPreviousPrice(selected.previousPriceCents, selected.priceCents) !== null;

  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <div className={cn("lg:sticky lg:self-start", shopStickyTopClass)}>
        <ProductGallery images={images} name={name} />
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-4">
            <h1 className="font-display text-3xl text-tinta md:text-4xl">{name}</h1>
            <FavoriteButton productId={productId} name={name} className="shrink-0" />
          </div>
          <FavoriteCount productId={productId} className="text-sm text-tinta/70" />
        </div>
        <p
          className={cn(
            "font-display text-2xl text-terracota-escura",
            hasPrevious && "flex flex-wrap items-baseline gap-x-3",
          )}
        >
          {formatMoney(selected.priceCents, currency)}
          <PreviousPrice
            previousCents={selected.previousPriceCents}
            currentCents={selected.priceCents}
            currency={currency}
            label={PreviousPriceLabel.Visible}
          />
        </p>
        <ProductDescription description={description} />
        {contentBlocks?.learnMore ? <LearnMoreDialog block={contentBlocks.learnMore} /> : null}
        {contentBlocks?.comparison ? <ProductComparison block={contentBlocks.comparison} /> : null}
        <VariantPicker
          variants={variants}
          currency={currency}
          value={selected.id}
          onChange={setPicked}
          sizeGuide={sizeGuide}
        />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-tinta">{texts.product.quantity}</p>
          <QuantityStepper value={quantity} onChange={setQuantity} />
        </div>
        <div className="sticky bottom-0 z-30 -mx-6 border-t border-borda bg-areia px-6 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0">
          <div className="flex items-start gap-4">
            <p
              className={cn(
                "shrink-0 pt-3 font-display text-xl text-terracota-escura lg:hidden",
                hasPrevious && "flex flex-col",
              )}
            >
              {formatMoney(selected.priceCents, currency)}
              <PreviousPrice
                previousCents={selected.previousPriceCents}
                currentCents={selected.priceCents}
                currency={currency}
              />
            </p>
            <AddToCartButton
              key={selected.id}
              className="min-w-0 flex-1"
              quantity={quantity}
              onAdd={(count) => {
                trackEvent(ClientEvent.AddToBagClick, {
                  id: productId,
                  origin: ClientEventOrigin.ProductPage,
                });
                return onAdd(selected.id, count);
              }}
            />
          </div>
        </div>
        {contentBlocks?.details ? <ProductDetailsBlock block={contentBlocks.details} /> : null}
      </div>
      <div className="lg:col-span-2">
        <ProductReviews productId={productId} />
      </div>
    </div>
  );
}

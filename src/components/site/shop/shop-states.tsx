import type { ReactElement } from "react";
import { CircleAlert } from "lucide-react";
import { shopLinkClass, shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

const SKELETON_COUNT = 6;
const LINE_COUNT = 3;
const ORDER_ROW_COUNT = 3;

export const ShopLoadingVariant = {
  Grid: "grid",
  Cart: "cart",
  Checkout: "checkout",
  Product: "product",
  Orders: "orders",
} as const;
export type ShopLoadingVariant = (typeof ShopLoadingVariant)[keyof typeof ShopLoadingVariant];

function GridSkeleton() {
  return (
    <div className="grid min-h-96 grid-cols-2 gap-6 md:grid-cols-3">
      {Array.from({ length: SKELETON_COUNT }, (_, index) => (
        <div key={index} className="flex flex-col gap-3">
          <div className={cn(shopSkeletonClass, "aspect-[4/5]")} />
          <div className={cn(shopSkeletonClass, "h-5 w-3/4")} />
          <div className={cn(shopSkeletonClass, "h-4 w-1/2")} />
        </div>
      ))}
    </div>
  );
}

function CartSkeleton() {
  return (
    <div className="flex min-h-80 flex-col gap-4">
      {Array.from({ length: LINE_COUNT }, (_, index) => (
        <div key={index} className="flex gap-4 border-b border-borda py-4">
          <div className="flex flex-1 flex-col gap-2">
            <div className={cn(shopSkeletonClass, "h-5 w-2/3")} />
            <div className={cn(shopSkeletonClass, "h-4 w-1/3")} />
            <div className={cn(shopSkeletonClass, "h-11 w-24")} />
          </div>
          <div className={cn(shopSkeletonClass, "h-5 w-16")} />
        </div>
      ))}
      <div className={cn(shopSkeletonClass, "h-12 w-40 rounded-full")} />
    </div>
  );
}

function CheckoutSkeleton() {
  return (
    <div className="flex min-h-[32rem] flex-col gap-4">
      {Array.from({ length: SKELETON_COUNT }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <div className={cn(shopSkeletonClass, "h-4 w-28")} />
          <div className={cn(shopSkeletonClass, "h-11 w-full")} />
        </div>
      ))}
      <div className={cn(shopSkeletonClass, "h-12 w-48 rounded-full")} />
    </div>
  );
}

function ProductSkeleton() {
  return (
    <div className="grid min-h-[32rem] gap-8 md:grid-cols-2">
      <div className={cn(shopSkeletonClass, "aspect-[4/5] w-full")} />
      <div className="flex flex-col gap-4">
        <div className={cn(shopSkeletonClass, "h-9 w-2/3")} />
        <div className={cn(shopSkeletonClass, "h-5 w-full")} />
        <div className={cn(shopSkeletonClass, "h-6 w-24")} />
        {Array.from({ length: LINE_COUNT }, (_, index) => (
          <div key={index} className={cn(shopSkeletonClass, "h-12 w-full")} />
        ))}
        <div className={cn(shopSkeletonClass, "h-12 w-48 rounded-full")} />
      </div>
    </div>
  );
}

function OrdersSkeleton() {
  return (
    <div className="flex min-h-64 flex-col">
      {Array.from({ length: ORDER_ROW_COUNT }, (_, index) => (
        <div key={index} className="flex items-center gap-4 border-b border-borda py-4">
          <div className="flex flex-1 flex-col gap-2">
            <div className={cn(shopSkeletonClass, "h-6 w-1/3")} />
            <div className={cn(shopSkeletonClass, "h-4 w-1/2")} />
          </div>
          <div className={cn(shopSkeletonClass, "h-5 w-16")} />
        </div>
      ))}
    </div>
  );
}

const skeletons: Record<ShopLoadingVariant, () => ReactElement> = {
  [ShopLoadingVariant.Grid]: GridSkeleton,
  [ShopLoadingVariant.Cart]: CartSkeleton,
  [ShopLoadingVariant.Checkout]: CheckoutSkeleton,
  [ShopLoadingVariant.Product]: ProductSkeleton,
  [ShopLoadingVariant.Orders]: OrdersSkeleton,
};

export function ShopLoading({
  variant = ShopLoadingVariant.Grid,
}: {
  variant?: ShopLoadingVariant;
}) {
  const texts = useShopTexts();
  const Skeleton = skeletons[variant];
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{texts.state.loading}</span>
      <div aria-hidden="true">
        <Skeleton />
      </div>
    </div>
  );
}

export function ShopError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const texts = useShopTexts();
  return (
    <div role="alert" className="flex flex-col items-start gap-1">
      <p className="flex items-start gap-2 text-terracota-escura">
        <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <span>{message}</span>
      </p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={shopLinkClass}>
          {texts.state.retry}
        </button>
      ) : null}
    </div>
  );
}

export function ShopEmpty() {
  const texts = useShopTexts();
  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-display text-xl text-tinta">{texts.state.emptyTitle}</h2>
      <p className="text-sm text-tinta-suave">{texts.state.emptyLead}</p>
    </div>
  );
}

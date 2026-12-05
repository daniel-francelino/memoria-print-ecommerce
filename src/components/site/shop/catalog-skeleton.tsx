import { shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

const SKELETON_CARDS = 8;
const SKELETON_CHIPS = 4;

export function CatalogSkeleton() {
  const texts = useShopTexts();
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-8">
      <span className="sr-only">{texts.state.loading}</span>
      <div aria-hidden="true" className="flex flex-col gap-8">
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: SKELETON_CHIPS }, (_, index) => (
            <div key={index} className={cn(shopSkeletonClass, "h-11 w-28 shrink-0 rounded-full")} />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_18rem]">
          <div className={cn(shopSkeletonClass, "h-11 w-full")} />
          <div className={cn(shopSkeletonClass, "h-11 w-full")} />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <div key={index} className="flex flex-col gap-3">
              <div className={cn(shopSkeletonClass, "aspect-[4/5] w-full")} />
              <div className={cn(shopSkeletonClass, "h-5 w-3/4")} />
              <div className={cn(shopSkeletonClass, "h-4 w-1/2")} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

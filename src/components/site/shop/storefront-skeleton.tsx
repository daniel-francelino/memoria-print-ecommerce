import { shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { cn } from "@/lib/shared/utils";

const SKELETON_ITEMS = 4;

export function StorefrontSkeleton() {
  return (
    <section
      className="mx-auto min-h-[34rem] w-full max-w-6xl px-6 py-12 md:min-h-[28rem]"
      aria-hidden
    >
      <div className="mb-8 flex flex-col gap-2">
        <div className={cn(shopSkeletonClass, "h-6 w-32")} />
        <div className={cn(shopSkeletonClass, "h-9 w-64 max-w-full")} />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: SKELETON_ITEMS }, (_, index) => (
          <div key={index} className="flex flex-col gap-3">
            <div className={cn(shopSkeletonClass, "aspect-[4/5] w-full")} />
            <div className={cn(shopSkeletonClass, "h-5 w-3/4")} />
            <div className={cn(shopSkeletonClass, "h-4 w-1/2")} />
          </div>
        ))}
      </div>
    </section>
  );
}

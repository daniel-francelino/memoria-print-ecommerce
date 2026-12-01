import { useRouterState } from "@tanstack/react-router";
import { ShoppingBag } from "lucide-react";
import { BagDrawer } from "@/components/site/shop/bag-drawer";
import { useCart } from "@/components/site/shop/use-cart";
import { useShopOpen } from "@/components/site/shop/use-shop-offer";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { BAG_PATH, SHOP_PATH, isPath } from "@/lib/site/shop/shop-paths";

const bagButtonClass =
  "relative flex size-11 items-center justify-center rounded-full border border-borda text-tinta transition-colors hover:text-terracota focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ShopNavLink({
  className,
  onNavigate,
}: {
  className: string;
  onNavigate?: () => void;
}) {
  const texts = useShopTexts();
  if (!useShopOpen()) return null;
  return (
    <a href={SHOP_PATH} onClick={onNavigate} className={className}>
      {texts.nav.shop}
    </a>
  );
}

function BagBadge({ count }: { count: number }) {
  return (
    <>
      <ShoppingBag className="size-5" aria-hidden />
      {count > 0 ? (
        <span
          data-testid="bag-count"
          className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-terracota text-xs font-semibold text-areia-clara"
        >
          {count}
        </span>
      ) : null}
    </>
  );
}

function BagLink() {
  const texts = useShopTexts();
  const onBagPage = useRouterState({
    select: (state) => isPath(state.location.pathname, BAG_PATH),
  });
  const count = (useCart().data?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  const label = count > 0 ? texts.nav.bagWithCount(count) : texts.nav.bag;
  if (onBagPage) {
    return (
      <a href={BAG_PATH} aria-label={label} className={bagButtonClass}>
        <BagBadge count={count} />
      </a>
    );
  }
  return (
    <BagDrawer>
      <button type="button" aria-label={label} className={bagButtonClass}>
        <BagBadge count={count} />
      </button>
    </BagDrawer>
  );
}

export function ShopBagLink() {
  return useShopOpen() ? <BagLink /> : null;
}

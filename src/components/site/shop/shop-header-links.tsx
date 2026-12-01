import { ShoppingBag } from "lucide-react";
import { useCart } from "@/components/site/shop/use-cart";
import { useShopOpen } from "@/components/site/shop/use-shop-offer";

const SHOP_PATH = "/shop";
const BAG_PATH = "/shop/cart";
const SHOP_LABEL = "Loja";
const BAG_LABEL = "Sacola";

export function ShopNavLink({
  className,
  onNavigate,
}: {
  className: string;
  onNavigate?: () => void;
}) {
  if (!useShopOpen()) return null;
  return (
    <a href={SHOP_PATH} onClick={onNavigate} className={className}>
      {SHOP_LABEL}
    </a>
  );
}

function BagLink() {
  const count = (useCart().data?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  return (
    <a
      href={BAG_PATH}
      aria-label={count > 0 ? `${BAG_LABEL}, ${count}` : BAG_LABEL}
      className="relative flex size-11 items-center justify-center rounded-full border border-borda text-tinta transition-colors hover:text-terracota"
    >
      <ShoppingBag className="size-5" aria-hidden />
      {count > 0 ? (
        <span
          data-testid="bag-count"
          className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-terracota text-xs font-semibold text-areia-clara"
        >
          {count}
        </span>
      ) : null}
    </a>
  );
}

export function ShopBagLink() {
  return useShopOpen() ? <BagLink /> : null;
}

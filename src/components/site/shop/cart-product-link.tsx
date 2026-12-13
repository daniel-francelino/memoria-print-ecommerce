import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

const NAME_LINK_CLASS =
  "rounded-sm hover:text-terracota-escura hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const IMAGE_LINK_CLASS =
  "block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const NO_TAB_INDEX = -1;

export function CartProductLink({
  productId,
  decorative = false,
  className,
  onNavigate,
  children,
}: {
  productId: string;
  decorative?: boolean;
  className?: string;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const lang = useShopLanguage();
  return (
    <Link
      to="/$lang/product/$productId"
      params={{ lang, productId }}
      onClick={onNavigate}
      aria-hidden={decorative || undefined}
      tabIndex={decorative ? NO_TAB_INDEX : undefined}
      className={cn(decorative ? IMAGE_LINK_CLASS : NAME_LINK_CLASS, className)}
    >
      {children}
    </Link>
  );
}

import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/shared/ui/breadcrumb";
import { ImageSource } from "@/components/site/shop/image-source";
import { ProductImage } from "@/components/site/shop/product-image";
import { shopCompactButtonClass, shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { productPath } from "@/lib/shared/content/store-paths";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import type { AccountOrder } from "@/lib/site/shop/account/account-orders-types";

export const ORDER_BLOCK_TITLE_CLASS = "font-display text-lg text-tinta";
const ROW_CLASS = "flex items-baseline justify-between gap-4";

export function OrderCrumbs() {
  const lang = useShopLanguage();
  const texts = useShopTexts().account.orderDetail;
  const trail = [
    { label: texts.breadcrumbAccount, link: true },
    { label: texts.breadcrumbOrders, link: true },
    { label: texts.title, link: false },
  ];
  return (
    <Breadcrumb aria-label={texts.breadcrumbLabel}>
      <BreadcrumbList className="text-tinta-suave">
        {trail.map((crumb, index) => (
          <Fragment key={crumb.label}>
            {index > 0 ? <BreadcrumbSeparator /> : null}
            <BreadcrumbItem>
              {crumb.link ? (
                <BreadcrumbLink asChild>
                  <Link
                    to="/$lang/account"
                    params={{ lang }}
                    className="inline-flex min-h-11 items-center hover:text-terracota"
                  >
                    {crumb.label}
                  </Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="text-tinta">{crumb.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function SummaryRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className={cn(ROW_CLASS, strong && "border-t border-borda pt-2 font-semibold")}>
      <dt className="text-tinta-suave">{label}</dt>
      <dd className="text-right tabular-nums text-tinta">{value}</dd>
    </div>
  );
}

export function OrderLines({ order }: { order: Pick<AccountOrder, "lines" | "currency"> }) {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.orderDetail;
  return (
    <ul aria-label={texts.itemsLabel} className="flex flex-col divide-y divide-borda">
      {order.lines.map((line) => (
        <li
          key={`${line.variantId}-${line.lineCents}`}
          className="flex gap-4 py-4 first:pt-0 last:pb-0"
        >
          <div className="w-20 shrink-0 sm:w-24">
            <ProductImage image={line.image} name={line.name} source={ImageSource.Thumb} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <a
              href={productPath(lang, line.productId)}
              className={cn(shopLinkClass, "self-start font-semibold [overflow-wrap:anywhere]")}
            >
              {line.name}
            </a>
            {line.sizeLabel ? <p className="text-sm text-tinta-suave">{line.sizeLabel}</p> : null}
            <p className="text-sm text-tinta-suave">
              {texts.unitPrice(formatMoney(line.unitCents, order.currency))} ·{" "}
              {texts.quantity(line.quantity)}
            </p>
            <p className="font-semibold tabular-nums text-tinta">
              {formatMoney(line.lineCents, order.currency)}
            </p>
            <a
              href={productPath(lang, line.productId)}
              className={cn(shopCompactButtonClass, "mt-1 self-start")}
            >
              {texts.viewProduct}
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}

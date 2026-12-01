import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";

export function PriceDisplay({
  cents,
  currency,
  from = false,
  as: Tag = "p",
}: {
  cents: number;
  currency: string;
  from?: boolean;
  as?: "p" | "span";
}) {
  const texts = useShopTexts();
  return (
    <Tag className="text-tinta">
      {from ? <span className="mr-1 text-sm text-tinta-suave">{texts.product.from}</span> : null}
      <span className="font-semibold">{formatMoney(cents, currency)}</span>
    </Tag>
  );
}

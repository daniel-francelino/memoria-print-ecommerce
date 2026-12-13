import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { validPreviousPrice } from "@/lib/site/shop/previous-price";

const LABEL_SEPARATOR = ":";

export const PreviousPriceLabel = { Hidden: "hidden", Visible: "visible" } as const;
export type PreviousPriceLabel = (typeof PreviousPriceLabel)[keyof typeof PreviousPriceLabel];

export function PreviousPrice({
  previousCents,
  currentCents,
  currency,
  label = PreviousPriceLabel.Hidden,
  className,
}: {
  previousCents: number | null | undefined;
  currentCents: number;
  currency: string;
  label?: PreviousPriceLabel;
  className?: string;
}) {
  const texts = useShopTexts();
  const previous = validPreviousPrice(previousCents, currentCents);
  if (previous === null) return null;
  const visible = label === PreviousPriceLabel.Visible;
  return (
    <span className={cn("inline-flex items-baseline gap-1 text-sm font-normal", className)}>
      <span className={visible ? "text-tinta-suave" : "sr-only"}>
        {texts.product.previousPrice}
        {LABEL_SEPARATOR}
      </span>
      <s className="text-tinta-suave">{formatMoney(previous, currency)}</s>
    </span>
  );
}

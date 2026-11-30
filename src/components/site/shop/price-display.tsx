import { formatMoney } from "@/lib/shared/format";

const FROM_LABEL = "a partir de";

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
  return (
    <Tag className="text-tinta">
      {from ? <span className="mr-1 text-sm text-tinta-suave">{FROM_LABEL}</span> : null}
      <span className="font-semibold">{formatMoney(cents, currency)}</span>
    </Tag>
  );
}

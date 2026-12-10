import { useState } from "react";
import { openBagDrawerAutomatically } from "@/components/site/shop/use-bag-drawer";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { CART_MAX_QUANTITY } from "@/lib/site/shop/cart-types";

export type AddOutcome = { ok: true } | { ok: false; message: string };

export function AddToCartButton({
  quantity,
  onAdd,
  disabled = false,
  className,
}: {
  quantity: number;
  onAdd: (quantity: number) => Promise<AddOutcome>;
  disabled?: boolean;
  className?: string;
}) {
  const texts = useShopTexts();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<AddOutcome | null>(null);

  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= CART_MAX_QUANTITY;
  const blocked = disabled || busy || !valid;

  const submit = async () => {
    if (blocked) return;
    setBusy(true);
    setOutcome(null);
    try {
      const result = await onAdd(quantity);
      setOutcome(result);
      if (result.ok) openBagDrawerAutomatically();
    } catch {
      setOutcome({ ok: false, message: texts.product.addFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <button
        type="button"
        onClick={submit}
        aria-disabled={blocked}
        className={cn(siteButtonClass("lg"), "w-full aria-disabled:opacity-60")}
      >
        {busy ? texts.product.adding : texts.pdp.addToBag}
      </button>
      <p role="status" aria-live="polite" className="sr-only">
        {outcome?.ok ? texts.pdp.added : null}
      </p>
      {outcome && !outcome.ok ? (
        <p role="alert" className="text-sm text-terracota-escura">
          {outcome.message}
        </p>
      ) : null}
    </div>
  );
}

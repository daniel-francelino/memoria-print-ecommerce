import { useState } from "react";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { CART_MAX_QUANTITY, type CartItem } from "@/lib/site/shop/cart-types";

const QUANTITY_LABEL = "Quantidade";
const UPDATE_LABEL = "Atualizar";
const REMOVE_LABEL = "Tirar da sacola";
const UNAVAILABLE_LABEL = "Este print não está disponível agora. Tire-o da sacola para continuar.";
const SKU_LABEL = "Ref.";

export function CartLine({
  item,
  currency,
  busy,
  onQuantity,
  onRemove,
}: {
  item: CartItem;
  currency: string;
  busy: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const [quantity, setQuantity] = useState(item.quantity);
  const inputId = `cart-qty-${item.variantId}`;
  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= CART_MAX_QUANTITY;
  const changed = quantity !== item.quantity;

  return (
    <li className="flex flex-col gap-3 border-b border-areia py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="font-display text-lg text-tinta">{item.productName}</p>
          <p className="text-sm text-tinta-suave">
            {SKU_LABEL} {item.sku}
          </p>
        </div>
        {item.lineCents === null ? null : (
          <PriceDisplay cents={item.lineCents} currency={currency} as="span" />
        )}
      </div>
      {item.available ? null : (
        <p role="alert" className="text-sm text-terracota">
          {UNAVAILABLE_LABEL}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={inputId} className="text-sm text-tinta-suave">
            {QUANTITY_LABEL}
          </label>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={1}
            max={CART_MAX_QUANTITY}
            value={quantity}
            disabled={busy}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="w-24 rounded-md border border-areia bg-areia-clara px-3 py-2 text-tinta"
          />
        </div>
        {changed ? (
          <button
            type="button"
            disabled={busy || !valid}
            onClick={() => onQuantity(quantity)}
            className="text-sm text-tinta underline disabled:opacity-60"
          >
            {UPDATE_LABEL}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          className="text-sm text-tinta-suave underline disabled:opacity-60"
        >
          {REMOVE_LABEL}
        </button>
      </div>
    </li>
  );
}

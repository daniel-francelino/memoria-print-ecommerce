import { useId, useState } from "react";
import { siteButtonClass } from "@/lib/site/button-class";
import { CART_MAX_QUANTITY } from "@/lib/site/shop/cart-types";

const QUANTITY_LABEL = "Quantidade";
const ADD_LABEL = "Levar para a sacola";
const ADDING_LABEL = "Adicionando…";
const ADDED_MESSAGE = "Print na sacola.";
const ADD_FAILED = "Não foi possível adicionar agora. Tente de novo.";
const BAG_LABEL = "Ver sacola";
const BAG_PATH = "/shop/cart";
const QUANTITY_RANGE_MESSAGE = `Escolha uma quantidade entre 1 e ${CART_MAX_QUANTITY}.`;

export type AddOutcome = { ok: true } | { ok: false; message: string };

export function AddToCartButton({
  onAdd,
  disabled = false,
}: {
  onAdd: (quantity: number) => Promise<AddOutcome>;
  disabled?: boolean;
}) {
  const quantityId = useId();
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<AddOutcome | null>(null);

  const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= CART_MAX_QUANTITY;
  const blocked = disabled || busy || !valid;

  const submit = async () => {
    if (blocked) return;
    setBusy(true);
    try {
      setOutcome(await onAdd(quantity));
    } catch {
      setOutcome({ ok: false, message: ADD_FAILED });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={quantityId} className="text-sm text-tinta">
        {QUANTITY_LABEL}
      </label>
      <input
        id={quantityId}
        type="number"
        inputMode="numeric"
        min={1}
        max={CART_MAX_QUANTITY}
        value={Number.isNaN(quantity) ? "" : quantity}
        aria-invalid={valid ? undefined : true}
        onChange={(event) => setQuantity(event.target.valueAsNumber)}
        className="h-10 w-24 rounded-md border border-borda bg-areia-clara px-3 text-sm text-tinta focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      {valid ? null : <p className="text-sm text-terracota">{QUANTITY_RANGE_MESSAGE}</p>}
      <button type="button" onClick={submit} disabled={blocked} className={siteButtonClass("md")}>
        {busy ? ADDING_LABEL : ADD_LABEL}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-tinta-suave">
        {outcome?.ok ? ADDED_MESSAGE : null}
        {outcome?.ok ? (
          <>
            {" "}
            <a href={BAG_PATH} className="underline">
              {BAG_LABEL}
            </a>
          </>
        ) : null}
      </p>
      {outcome && !outcome.ok ? (
        <p role="alert" className="text-sm text-terracota">
          {outcome.message}
        </p>
      ) : null}
    </div>
  );
}

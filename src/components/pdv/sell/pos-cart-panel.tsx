import { ClipboardList, Minus, Pause, Plus, Trash2, Wallet } from "lucide-react";

import { CustomerPicker } from "@/components/erp/customers/customer-picker";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { formatMoney } from "@/lib/shared/format";

import type { CartTotals, Draft } from "./pos-sell-draft";

/** What the cart panel asks the screen to do. */
export type PosCartActions = {
  patch: (next: Partial<Draft>) => void;
  setQuantity: (id: string, quantity: number) => void;
  hold: () => void;
  charge: () => void;
  createOrder: () => void;
};

/** The cart: its lines, the customer, the discount, the total and the buttons to charge or hold. */
export function PosCartPanel({
  draft,
  totals,
  can,
  hasMadeToOrder,
  actions,
}: {
  draft: Draft;
  totals: CartTotals;
  can: { price: boolean; discount: boolean; order: boolean };
  /** Some line is made to order: it cannot be sold directly. */
  hasMadeToOrder: boolean;
  actions: PosCartActions;
}) {
  const { cart, customer, discountKind, discount } = draft;
  const empty = cart.length === 0;
  return (
    <div className="flex h-full flex-col gap-3">
      {empty ? (
        <p className="py-6 text-center text-muted-foreground">
          Toque em um artigo para adicioná-lo.
        </p>
      ) : (
        <ul className="space-y-2">
          {cart.map((line) => (
            <li
              key={line.id}
              className="space-y-2 rounded-xl border border-border bg-background p-3"
            >
              <p className="text-sm font-medium text-foreground">
                {line.productName} · {line.label}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label="Menos uma unidade"
                  onClick={() => actions.setQuantity(line.id, line.quantity - 1)}
                >
                  <Minus aria-hidden="true" />
                </Button>
                <span className="w-8 text-center text-lg font-medium" aria-live="polite">
                  {line.quantity}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label="Mais uma unidade"
                  onClick={() => actions.setQuantity(line.id, line.quantity + 1)}
                >
                  <Plus aria-hidden="true" />
                </Button>
                <Input
                  aria-label={`Preço de ${line.label}`}
                  className="w-24"
                  inputMode="decimal"
                  disabled={!can.price}
                  value={line.price}
                  onChange={(event) =>
                    actions.patch({
                      cart: cart.map((item) =>
                        item.id === line.id ? { ...item, price: event.target.value } : item,
                      ),
                    })
                  }
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="ml-auto text-destructive"
                  aria-label={`Remover ${line.label}`}
                  onClick={() => actions.setQuantity(line.id, 0)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
              {line.supply === undefined && line.quantity > line.available ? (
                <p className="text-xs text-destructive">
                  Só há {line.available} disponíveis: o servidor vai recusar esta venda.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <CustomerPicker
        value={customer}
        onChange={(next) => actions.patch({ customer: next })}
        optional
      />

      {can.discount && !empty ? (
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="pos-discount">Desconto</Label>
            <Input
              id="pos-discount"
              inputMode="decimal"
              value={discount}
              onChange={(event) => actions.patch({ discount: event.target.value })}
            />
          </div>
          <Select
            value={discountKind}
            onValueChange={(value) =>
              actions.patch({ discountKind: value as "percent" | "amount" })
            }
          >
            <SelectTrigger aria-label="Tipo de desconto" className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="percent">%</SelectItem>
              <SelectItem value="amount">€</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <dl className="mt-auto space-y-1 border-t border-border pt-3">
        {totals.discountCents > 0 ? (
          <div className="flex justify-between text-sm">
            <dt className="text-muted-foreground">Desconto</dt>
            <dd>−{formatMoney(totals.discountCents)}</dd>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between">
          <dt className="text-muted-foreground">Total</dt>
          <dd className="font-display text-3xl text-foreground" aria-live="polite">
            {formatMoney(totals.total)}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button type="button" variant="outline" size="lg" disabled={empty} onClick={actions.hold}>
          <Pause aria-hidden="true" />
          Em espera
        </Button>
        <Button type="button" size="lg" disabled={empty || hasMadeToOrder} onClick={actions.charge}>
          <Wallet aria-hidden="true" />
          Cobrar
        </Button>
      </div>
      {hasMadeToOrder ? (
        <p className="text-sm text-muted-foreground">
          Há artigos por produzir: não se vendem diretamente. Crie uma encomenda.
        </p>
      ) : null}
      {can.order ? (
        <Button
          type="button"
          variant={hasMadeToOrder ? "default" : "outline"}
          size="lg"
          className="w-full"
          disabled={empty}
          onClick={actions.createOrder}
        >
          <ClipboardList aria-hidden="true" />
          Criar encomenda
        </Button>
      ) : null}
    </div>
  );
}

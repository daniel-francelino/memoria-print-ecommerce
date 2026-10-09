import { Link } from "@tanstack/react-router";
import { CheckCheck, HandCoins, X } from "lucide-react";

import { FormError } from "@/components/admin/auth-shell";
import { TextAreaField } from "@/components/admin/form-fields";
import { CustomerPicker } from "@/components/customers/customer-picker";
import { PaymentLinesEditor } from "@/components/payments/payment-lines";
import { SaleCartLine } from "@/components/sales/sale-cart-line";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SaleCart } from "@/hooks/use-sale-cart";
import type { SaleCheckout } from "@/hooks/use-sale-checkout";
import { formatMoney } from "@/lib/format";
import { DiscountKind } from "@/lib/sales/cart";

function Discount({ cart }: { cart: SaleCart }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-2">
      <div className="space-y-1.5">
        <Label htmlFor="sale-discount">Desconto</Label>
        <Input
          id="sale-discount"
          inputMode={cart.discountKind === DiscountKind.Amount ? "numeric" : "decimal"}
          placeholder={cart.discountKind === DiscountKind.Amount ? "0,00" : "0"}
          value={cart.discount}
          onChange={(event) => cart.setDiscount(event.target.value)}
        />
      </div>
      <Select
        value={cart.discountKind}
        onValueChange={(value) => cart.setDiscountKind(value as DiscountKind)}
      >
        <SelectTrigger aria-label="Tipo de desconto" className="w-24">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={DiscountKind.Percent}>%</SelectItem>
          <SelectItem value={DiscountKind.Amount}>€</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

function Totals({ cart }: { cart: SaleCart }) {
  return (
    <dl className="space-y-1 text-sm">
      <div className="flex justify-between">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd>{formatMoney(cart.subtotal)}</dd>
      </div>
      {cart.discountCents > 0 ? (
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Desconto</dt>
          <dd>−{formatMoney(cart.discountCents)}</dd>
        </div>
      ) : null}
      <div className="flex justify-between text-base font-medium text-foreground">
        <dt>Total</dt>
        <dd aria-live="polite">{formatMoney(cart.total)}</dd>
      </div>
    </dl>
  );
}

function Payments({ cart, checkout }: { cart: SaleCart; checkout: SaleCheckout }) {
  if (checkout.payments.length === 0) {
    return (
      <Button type="button" variant="outline" className="w-full" onClick={checkout.startPayment}>
        <HandCoins aria-hidden="true" />
        Receber agora
      </Button>
    );
  }
  return (
    <div className="space-y-2">
      <PaymentLinesEditor
        lines={checkout.payments}
        onChange={checkout.setPayments}
        toCollectCents={cart.total}
        idPrefix="pos"
        askTendered={false}
      />
      <Button type="button" variant="ghost" size="sm" onClick={() => checkout.setPayments([])}>
        <X aria-hidden="true" />
        Não receber agora
      </Button>
    </div>
  );
}

/** The cart, the customer, the discount, the payments and the button that confirms the sale. */
export function SaleCartPanel({ cart, checkout }: { cart: SaleCart; checkout: SaleCheckout }) {
  const filled = cart.lines.length > 0;

  return (
    <aside className="space-y-4 rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-4 lg:self-start">
      <h2 className="font-display text-xl text-foreground">Carrinho</h2>

      {checkout.lastSale ? (
        <p className="rounded-lg bg-accent p-3 text-sm text-foreground" role="status">
          Venda registada.{" "}
          <Link
            to="/admin/sales/$saleId"
            params={{ saleId: checkout.lastSale.id }}
            className="underline underline-offset-2"
          >
            Ver venda
          </Link>
        </p>
      ) : null}

      {filled ? (
        <ul className="space-y-2">
          {cart.lines.map((line) => (
            <SaleCartLine
              key={line.id}
              line={line}
              canPrice={checkout.canPrice}
              onQuantity={(quantity) => cart.setQuantity(line.id, quantity)}
              onPrice={(price) => cart.setPrice(line.id, price)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Toque num artigo para o acrescentar.</p>
      )}

      <CustomerPicker
        value={checkout.customer}
        onChange={checkout.setCustomer}
        disabled={checkout.busy}
        optional
      />

      {checkout.canDiscount && filled ? <Discount cart={cart} /> : null}

      <Totals cart={cart} />

      {filled && cart.total === 0 ? (
        <TextAreaField
          id="sale-zero"
          label="Justificação (venda a zero)"
          rows={2}
          maxLength={300}
          value={checkout.zeroReason}
          onValueChange={checkout.setZeroReason}
        />
      ) : null}

      {filled && cart.total > 0 && checkout.canPay ? (
        <Payments cart={cart} checkout={checkout} />
      ) : null}

      {filled && checkout.remaining > 0 ? (
        <div className="space-y-1.5">
          <DatePickerField
            id="sale-due"
            label={`Por receber ${formatMoney(checkout.remaining)} — vencimento`}
            hint="Escolha quando espera receber o valor em falta."
            value={checkout.dueDate}
            onChange={checkout.setDueDate}
            clearable
          />
          <p className="text-xs text-muted-foreground">
            É preciso escolher o cliente para ficar valor por receber.
          </p>
        </div>
      ) : null}

      <FormError message={checkout.error} />

      <Button
        type="button"
        className="w-full"
        size="lg"
        disabled={checkout.busy || !filled}
        onClick={() => void checkout.confirm()}
      >
        <CheckCheck aria-hidden="true" />
        {checkout.busy ? "A concluir…" : "Concluir venda"}
      </Button>
    </aside>
  );
}

import { useState } from "react";
import { toast } from "sonner";

import type { PickedCustomer } from "@/components/erp/customers/customer-picker";
import {
  linesTotal,
  needsVerification,
  newLine,
  toPayloadLines,
  type DraftLine,
} from "@/components/erp/payments/payment-lines";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { parseEurosToCents } from "@/lib/shared/format";
import { DiscountKind } from "@/lib/erp/sales/cart";
import { createSaleSchema } from "@/lib/erp/sales/schemas";
import { createSale } from "@/lib/erp/sales/sales.functions";

import type { SaleCart } from "./use-sale-cart";
import type { SaleChannel } from "./use-sale-channel";

/**
 * Everything between a filled cart and a confirmed sale: customer, payments, the amount left to
 * collect and the request itself. Nothing is announced as done before the server answers, and the
 * cart is kept when the server refuses (for example the last unit is gone).
 */
export function useSaleCheckout({
  cart,
  channel,
  fairContext,
  onSold,
}: {
  cart: SaleCart;
  channel: SaleChannel;
  /** Selling at a fair edition: the sale is attached to it. */
  fairContext: { id: string; name: string } | undefined;
  onSold: () => void;
}) {
  const auth = useAuth();
  const canPrice = can(auth, "prices.update");
  const canDiscount = can(auth, "sales.apply_discount");
  const canPay = can(auth, "payments.register");

  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [zeroReason, setZeroReason] = useState("");
  const [payments, setPayments] = useState<DraftLine[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [lastSale, setLastSale] = useState<{ id: string } | null>(null);

  useUnsavedChanges(cart.lines.length > 0 && !busy);

  const paid = linesTotal(payments);
  const remaining = Math.max(cart.total - paid, 0);

  async function confirm() {
    if (busy) return;
    setError(null);

    if (needsVerification(payments)) {
      setError("Confirme que verificou a recepção do valor (exceto dinheiro).");
      return;
    }

    const fairName = channel.fair.trim();
    const parsed = createSaleSchema.safeParse({
      channel: channel.channel,
      ...(!fairContext && fairName ? { channelRef: fairName } : {}),
      ...(fairContext ? { fairId: fairContext.id } : {}),
      customerId: customer?.id ?? null,
      items: cart.lines.map((line) => {
        const price = parseEurosToCents(line.price);
        return {
          variantId: line.id,
          quantity: line.quantity,
          ...(canPrice && price !== line.priceCents ? { unitPriceCents: price ?? Number.NaN } : {}),
        };
      }),
      ...(canDiscount && cart.discountKind === DiscountKind.Amount && cart.discountCents > 0
        ? { discountCents: cart.discountCents }
        : {}),
      ...(canDiscount && cart.discountKind === DiscountKind.Percent && cart.percent > 0
        ? { discountPercent: cart.percent }
        : {}),
      ...(cart.total === 0 && zeroReason.trim() ? { zeroReason: zeroReason.trim() } : {}),
      payments: toPayloadLines(payments),
      dueDate: dueDate || null,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados da venda.");
      return;
    }
    if (paid > cart.total) {
      setError("O pagamento ultrapassa o total da venda.");
      return;
    }
    if (remaining > 0 && !customer) {
      setError("Para deixar valor por receber, escolha o cliente.");
      return;
    }
    if (remaining > 0 && !dueDate) {
      setError("Indique o vencimento do valor que fica por receber.");
      return;
    }

    setBusy(true);
    const result = await createSale({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    toast.success("Venda concluída.");
    setLastSale({ id: result.id });
    cart.clear();
    setCustomer(null);
    setZeroReason("");
    setPayments([]);
    setDueDate("");
    setAttempt(crypto.randomUUID());
    onSold();
  }

  return {
    canPrice,
    canDiscount,
    canPay,
    customer,
    setCustomer,
    zeroReason,
    setZeroReason,
    payments,
    setPayments,
    dueDate,
    setDueDate,
    busy,
    error,
    lastSale,
    dismissLastSale: () => setLastSale(null),
    paid,
    remaining,
    startPayment: () => setPayments([newLine((cart.total / 100).toFixed(2).replace(".", ","))]),
    confirm,
  };
}

export type SaleCheckout = ReturnType<typeof useSaleCheckout>;

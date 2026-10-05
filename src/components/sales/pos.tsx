import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { CustomerPicker, type PickedCustomer } from "@/components/customers/customer-picker";
import {
  PaymentLinesEditor,
  linesTotal,
  needsVerification,
  newLine,
  toPayloadLines,
  type DraftLine,
} from "@/components/payments/payment-lines";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/format";
import { createSaleSchema } from "@/lib/sales/schemas";
import { searchFairVariants } from "@/lib/fairs/fairs.functions";
import { createSale, searchSaleVariants } from "@/lib/sales/sales.functions";
import type { ChannelOption, SaleVariant } from "@/lib/sales/types";

type CartLine = SaleVariant & { quantity: number; price: string };

const CHANNEL_KEY = "memoria.sales.channel";
const FAIR_KEY = "memoria.sales.fair";

/** The channel and fair stay for the session (they are only a convenience; never required to exist). */
const remembered = (key: string) => {
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};
const remember = (key: string, value: string) => {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    /* storage unavailable: nothing to do */
  }
};

/**
 * Counter / fair sale: search, tap to add, split payment, confirm. Nothing is announced as done before
 * the server answers, and the cart is kept when the server refuses (for example the last unit is gone).
 */
export function SalePos({
  channels,
  fairContext,
}: {
  channels: ChannelOption[];
  /** Selling at a fair edition: only what is on the stand can be sold, and the sale is attached to it. */
  fairContext?: { id: string; name: string } | undefined;
}) {
  const auth = useAuth();
  const canPrice = can(auth, "prices.update");
  const canDiscount = can(auth, "sales.apply_discount");
  const canPay = can(auth, "payments.register");

  const [channel, setChannel] = useState(() => {
    if (fairContext) return "fair";
    const saved = remembered(CHANNEL_KEY);
    return channels.some((item) => item.key === saved) ? saved : (channels[0]?.key ?? "direct");
  });
  const [fair, setFair] = useState(() => remembered(FAIR_KEY));
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [discountKind, setDiscountKind] = useState<"percent" | "amount">("percent");
  const [discount, setDiscount] = useState("");
  const [zeroReason, setZeroReason] = useState("");
  const [payments, setPayments] = useState<DraftLine[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const [lastSale, setLastSale] = useState<{ id: string } | null>(null);

  useUnsavedChanges(cart.length > 0 && !busy);

  const debounced = useDebouncedValue(search.trim(), 250);
  const { data: found, isFetching } = useQuery({
    queryKey: ["sale-variants", debounced, fairContext?.id ?? null],
    queryFn: () =>
      fairContext
        ? searchFairVariants({ data: { fairId: fairContext.id, search: debounced || undefined } })
        : searchSaleVariants({ data: { search: debounced || undefined } }),
  });

  useEffect(() => {
    if (!fairContext) remember(CHANNEL_KEY, channel);
  }, [channel, fairContext]);
  useEffect(() => {
    if (!fairContext) remember(FAIR_KEY, fair);
  }, [fair, fairContext]);

  const subtotal = cart.reduce((sum, line) => {
    const price = parseEurosToCents(line.price);
    return sum + line.quantity * (typeof price === "number" ? price : line.priceCents);
  }, 0);
  const discountValue = parseEurosToCents(discountKind === "amount" ? discount : "0") ?? 0;
  const percentValue = discountKind === "percent" ? Number(discount.replace(",", ".")) || 0 : 0;
  const discountCents =
    discountKind === "percent" ? Math.round((subtotal * percentValue) / 100) : discountValue;
  const total = Math.max(subtotal - discountCents, 0);
  const paid = linesTotal(payments);
  const remaining = Math.max(total - paid, 0);

  function add(variant: SaleVariant) {
    setLastSale(null);
    setCart((current) => {
      const existing = current.find((line) => line.id === variant.id);
      if (existing) {
        return current.map((line) =>
          line.id === variant.id ? { ...line, quantity: Math.min(line.quantity + 1, 999) } : line,
        );
      }
      return [
        ...current,
        { ...variant, quantity: 1, price: centsToEurosInput(variant.priceCents) },
      ];
    });
  }

  const setQuantity = (id: string, quantity: number) =>
    setCart((current) =>
      quantity <= 0
        ? current.filter((line) => line.id !== id)
        : current.map((line) =>
            line.id === id ? { ...line, quantity: Math.min(quantity, 999) } : line,
          ),
    );

  function startPayment() {
    setPayments([newLine((total / 100).toFixed(2).replace(".", ","))]);
  }

  async function confirm() {
    if (busy) return;
    setError(null);

    if (needsVerification(payments)) {
      setError("Confirme que verificou a receção do valor (exceto numerário).");
      return;
    }

    const parsed = createSaleSchema.safeParse({
      channel,
      ...(!fairContext && fair.trim() ? { channelRef: fair.trim() } : {}),
      ...(fairContext ? { fairId: fairContext.id } : {}),
      customerId: customer?.id ?? null,
      items: cart.map((line) => {
        const price = parseEurosToCents(line.price);
        return {
          variantId: line.id,
          quantity: line.quantity,
          ...(canPrice && price !== line.priceCents ? { unitPriceCents: price ?? Number.NaN } : {}),
        };
      }),
      ...(canDiscount && discountKind === "amount" && discountCents > 0 ? { discountCents } : {}),
      ...(canDiscount && discountKind === "percent" && percentValue > 0
        ? { discountPercent: percentValue }
        : {}),
      ...(total === 0 && zeroReason.trim() ? { zeroReason: zeroReason.trim() } : {}),
      payments: toPayloadLines(payments),
      dueDate: dueDate || null,
      idempotencyKey: attempt,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os dados da venda.");
      return;
    }
    if (paid > total) {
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
    setCart([]);
    setCustomer(null);
    setDiscount("");
    setZeroReason("");
    setPayments([]);
    setDueDate("");
    setSearch("");
    setAttempt(crypto.randomUUID());
  }

  const needsFair = channel === "fair";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
      <section className="space-y-4">
        {fairContext ? (
          <p
            className="rounded-2xl border border-border bg-card p-4 text-sm text-foreground"
            role="status"
          >
            Venda na feira <strong>{fairContext.name}</strong>. Só se vende o que está na banca;
            para mais stock registe um reforço na ficha da feira.
          </p>
        ) : (
          <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sale-channel">Canal</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger id="sale-channel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {channels.map((item) => (
                    <SelectItem key={item.key} value={item.key}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {needsFair || fair ? (
              <div className="space-y-1.5">
                <Label htmlFor="sale-fair">{needsFair ? "Feira" : "Referência do canal"}</Label>
                <Input
                  id="sale-fair"
                  maxLength={120}
                  value={fair}
                  placeholder={needsFair ? "Nome da feira" : "Opcional"}
                  onChange={(event) => setFair(event.target.value)}
                />
              </div>
            ) : null}
          </div>
        )}

        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <Input
            type="search"
            aria-label="Pesquisar artigo"
            placeholder="Pesquisar artigo por nome ou SKU"
            value={search}
            maxLength={80}
            onChange={(event) => setSearch(event.target.value)}
          />
          {found && !found.ok ? <p className="text-sm text-destructive">{found.message}</p> : null}
          <ul
            className={
              isFetching ? "grid gap-2 opacity-70 sm:grid-cols-2" : "grid gap-2 sm:grid-cols-2"
            }
          >
            {found?.ok && found.variants.length === 0 ? (
              <li className="col-span-full py-4 text-center text-sm text-muted-foreground">
                Nenhum artigo encontrado. Só artigos de stock podem ser vendidos diretamente.
              </li>
            ) : null}
            {found?.ok
              ? found.variants.map((variant) => {
                  const inCart = cart.find((line) => line.id === variant.id)?.quantity ?? 0;
                  const none = variant.available <= 0;
                  return (
                    <li key={variant.id}>
                      <button
                        type="button"
                        disabled={none}
                        onClick={() => add(variant)}
                        className="flex h-full min-h-16 w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <span className="min-w-0">
                          <span className="block font-medium text-foreground">
                            {variant.productName} · {variant.label}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {variant.sku} ·{" "}
                            {none ? "Sem disponibilidade" : `disponível ${variant.available}`}
                            {inCart ? ` · no carrinho ${inCart}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-foreground">
                          {formatMoney(variant.priceCents)}
                        </span>
                      </button>
                    </li>
                  );
                })
              : null}
          </ul>
        </div>
      </section>

      <aside className="space-y-4 rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-4 lg:self-start">
        <h2 className="font-display text-xl text-foreground">Carrinho</h2>

        {lastSale ? (
          <p className="rounded-lg bg-accent p-3 text-sm text-foreground" role="status">
            Venda registada.{" "}
            <Link
              to="/admin/sales/$saleId"
              params={{ saleId: lastSale.id }}
              className="underline underline-offset-2"
            >
              Ver venda
            </Link>
          </p>
        ) : null}

        {cart.length === 0 ? (
          <p className="text-sm text-muted-foreground">Toque num artigo para o acrescentar.</p>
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
                    onClick={() => setQuantity(line.id, line.quantity - 1)}
                  >
                    −
                  </Button>
                  <span className="w-8 text-center text-sm" aria-live="polite">
                    {line.quantity}
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label="Mais uma unidade"
                    onClick={() => setQuantity(line.id, line.quantity + 1)}
                  >
                    +
                  </Button>
                  <Input
                    aria-label={`Preço de ${line.label}`}
                    className="h-9 w-24"
                    inputMode="decimal"
                    disabled={!canPrice}
                    value={line.price}
                    onChange={(event) =>
                      setCart((current) =>
                        current.map((item) =>
                          item.id === line.id ? { ...item, price: event.target.value } : item,
                        ),
                      )
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setQuantity(line.id, 0)}
                  >
                    Retirar
                  </Button>
                </div>
                {line.quantity > line.available ? (
                  <p className="text-xs text-destructive">
                    Só há {line.available} disponíveis: o servidor vai recusar esta venda.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <CustomerPicker value={customer} onChange={setCustomer} disabled={busy} optional />

        {canDiscount && cart.length > 0 ? (
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="sale-discount">Desconto</Label>
              <Input
                id="sale-discount"
                inputMode="decimal"
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
              />
            </div>
            <Select
              value={discountKind}
              onValueChange={(value) => setDiscountKind(value as "percent" | "amount")}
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

        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd>{formatMoney(subtotal)}</dd>
          </div>
          {discountCents > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Desconto</dt>
              <dd>−{formatMoney(discountCents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-medium text-foreground">
            <dt>Total</dt>
            <dd aria-live="polite">{formatMoney(total)}</dd>
          </div>
        </dl>

        {cart.length > 0 && total === 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="sale-zero">Justificação (venda a zero)</Label>
            <Textarea
              id="sale-zero"
              rows={2}
              maxLength={300}
              value={zeroReason}
              onChange={(event) => setZeroReason(event.target.value)}
            />
          </div>
        ) : null}

        {cart.length > 0 && total > 0 && canPay ? (
          payments.length === 0 ? (
            <Button type="button" variant="outline" className="w-full" onClick={startPayment}>
              Receber agora
            </Button>
          ) : (
            <div className="space-y-2">
              <PaymentLinesEditor
                lines={payments}
                onChange={setPayments}
                toCollectCents={total}
                idPrefix="pos"
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setPayments([])}>
                Não receber agora
              </Button>
            </div>
          )
        ) : null}

        {cart.length > 0 && remaining > 0 ? (
          <div className="space-y-1.5">
            <DatePickerField
              id="sale-due"
              label={`Por receber ${formatMoney(remaining)} — vencimento`}
              hint="Escolha quando espera receber o valor em falta."
              value={dueDate}
              onChange={setDueDate}
              clearable
            />
            <p className="text-xs text-muted-foreground">
              É preciso escolher o cliente para ficar valor por receber.
            </p>
          </div>
        ) : null}

        <FormError message={error} />

        <Button
          type="button"
          className="w-full"
          size="lg"
          disabled={busy || cart.length === 0}
          onClick={() => void confirm()}
        >
          {busy ? "A concluir…" : "Concluir venda"}
        </Button>
      </aside>
    </div>
  );
}

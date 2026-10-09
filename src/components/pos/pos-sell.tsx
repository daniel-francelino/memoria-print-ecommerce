import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ClipboardList,
  Minus,
  Pause,
  Play,
  Plus,
  ShoppingCart,
  Trash2,
  Pin,
  PinOff,
  ScanBarcode,
  Sun,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { CustomerPicker, type PickedCustomer } from "@/components/customers/customer-picker";
import {
  PaymentLinesEditor,
  centsText,
  linesTotal,
  needsVerification,
  newLine,
  toPayloadLines,
  type DraftLine,
} from "@/components/payments/payment-lines";
import { PosHeader, useOnline } from "@/components/pos/pos-header";
import { PosOrderDialog } from "@/components/pos/pos-order-dialog";
import { PosScanner, canScanWithCamera } from "@/components/pos/pos-scanner";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { reinforceFairStock } from "@/lib/fairs/fairs.functions";
import { searchOrderVariants } from "@/lib/orders/orders.functions";
import { centsToEurosInput, formatMoney, parseEurosToCents } from "@/lib/format";
import {
  createPosSale,
  findPosSaleByKey,
  listPosFilters,
  searchPosVariants,
} from "@/lib/pos/pos.functions";
import { posSaleSchema } from "@/lib/pos/schemas";
import { sessionCode, type PosSession, type PosVariant } from "@/lib/pos/types";
import type { SaleVariant } from "@/lib/sales/types";
import { cn } from "@/lib/utils";
import { Offer } from "@/lib/catalog/types";
import { PaymentMethod } from "@/lib/payments/types";

/** `supply` and `offer` only come from the order search: made-to-order lines cannot be sold directly. */
type GridVariant = SaleVariant & {
  supply?: "stock" | "made_to_order";
  offer?: "authorial" | "custom";
};
type CartLine = GridVariant & { quantity: number; price: string };
type Filter = { kind: "category" | "collection"; id: string } | null;
type Draft = {
  cart: CartLine[];
  customer: PickedCustomer | null;
  discountKind: "percent" | "amount";
  discount: string;
  attempt: string;
  /** True from the moment the sale is sent until the server answers: a reload then verifies by the key. */
  pending?: boolean;
  savedAt: number;
};

const NOTES = [5, 10, 20, 50];

/** Preferences and pinned shortcuts belong to the device (not to the session): they stay between days. */
const PREFS_KEY = "memoria.pos.prefs";
const FAVORITES_KEY = "memoria.pos.favorites";
type Favorite = { id: string; sku: string; name: string };
const MAX_FAVORITES = 12;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable);

/** Browser storage is only a convenience (private windows, blocked storage): never required. */
const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
};

const emptyDraft = (): Draft => ({
  cart: [],
  customer: null,
  discountKind: "percent",
  discount: "",
  attempt: crypto.randomUUID(),
  savedAt: Date.now(),
});

/**
 * Full-screen sale: tap to add, charge, confirm. Nothing is shown as sold before the server answers. The
 * cart survives a reload and several carts can be put on hold on this device (they never reserve stock).
 */
export function PosSell({ session }: { session: PosSession }) {
  const auth = useAuth();
  const canPrice = can(auth, "prices.update");
  const canDiscount = can(auth, "sales.apply_discount");
  const canPay = can(auth, "payments.register");
  const canReinforce = can(auth, "stock.adjust") && can(auth, "fairs.view");
  const canOrder = can(auth, "orders.create") && can(auth, "orders.change_status");
  const online = useOnline();
  const queryClient = useQueryClient();

  const draftKey = `memoria.pos.${session.id}.draft`;
  const heldKey = `memoria.pos.${session.id}.held`;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [held, setHeld] = useState<Draft[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>(null);
  const [orderMode, setOrderMode] = useState(false);
  const [keepAwake, setKeepAwake] = useState(true);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanSupported, setScanSupported] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderDone, setOrderDone] = useState<{ id: string } | null>(null);
  const [reinforce, setReinforce] = useState<PosVariant | null>(null);
  const [reinforceQty, setReinforceQty] = useState("");
  const [reinforceBusy, setReinforceBusy] = useState(false);
  const [reinforceError, setReinforceError] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payments, setPayments] = useState<DraftLine[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [zeroReason, setZeroReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; total: number; change: number } | null>(null);

  const { cart, customer, discountKind, discount, attempt } = draft;
  const patch = (next: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...next, savedAt: Date.now() }));

  useEffect(() => {
    const saved = read<Draft>(draftKey, emptyDraft());
    setHeld(read<Draft[]>(heldKey, []));
    setDraft(saved);
    setHydrated(true);

    // A sale was being sent when the page closed: ask the server by its key before anything else.
    if (!saved.pending) return;
    void findPosSaleByKey({ data: { key: saved.attempt } })
      .then((result) => {
        if (result.ok && result.sale) {
          setDone({ id: result.sale.id, total: result.sale.totalCents, change: 0 });
          setDraft(emptyDraft());
          toast.success(`Venda ${result.sale.number} já estava concluída.`);
        } else if (result.ok) {
          setDraft((current) => ({ ...current, pending: false }));
          toast.info("A venda anterior não chegou a ser concluída. O carrinho foi mantido.");
        }
      })
      .catch(() => {
        toast.warning("Não foi possível verificar a venda anterior. Verifique sua conexão.");
      });
  }, [draftKey, heldKey]);
  useEffect(() => {
    if (hydrated) write(draftKey, cart.length > 0 ? draft : null);
  }, [hydrated, draft, cart.length, draftKey]);
  useEffect(() => {
    if (hydrated) write(heldKey, held.length > 0 ? held : null);
  }, [hydrated, held, heldKey]);

  useEffect(() => {
    const prefs = read<{ keepAwake?: boolean }>(PREFS_KEY, {});
    setKeepAwake(prefs.keepAwake ?? true);
    setFavorites(read<Favorite[]>(FAVORITES_KEY, []));
    setScanSupported(canScanWithCamera());
  }, []);
  useEffect(() => {
    write(PREFS_KEY, { keepAwake });
  }, [keepAwake]);
  useEffect(() => {
    write(FAVORITES_KEY, favorites.length > 0 ? favorites : null);
  }, [favorites]);

  // The screen stays on while selling: it must not lock in the middle of a sale.
  const wake = useWakeLock(keepAwake);

  const debounced = useDebouncedValue(search.trim(), 250);
  const { data: found, isFetching } = useQuery({
    queryKey: ["pos-variants", session.id, debounced, filter?.kind ?? null, filter?.id ?? null],
    queryFn: () =>
      searchPosVariants({
        data: {
          sessionId: session.id,
          ...(debounced ? { search: debounced } : {}),
          ...(filter?.kind === "category" ? { categoryId: filter.id } : {}),
          ...(filter?.kind === "collection" ? { collectionId: filter.id } : {}),
        },
      }),
    placeholderData: (previous) => previous,
  });
  // "Sob encomenda": every active variation, including made-to-order and custom ones.
  const { data: orderFound, isFetching: orderFetching } = useQuery({
    queryKey: ["pos-order-variants", debounced],
    enabled: orderMode,
    queryFn: async () => {
      const result = await searchOrderVariants({ data: { search: debounced || undefined } });
      if (!result.ok) return result;
      return {
        ok: true as const,
        variants: result.variants.map((item): PosVariant & GridVariant => ({
          id: item.id,
          sku: item.sku,
          productName: item.productName,
          label: item.label,
          priceCents: item.priceCents,
          available: item.available ?? 0,
          categoryId: null,
          collectionId: null,
          sold: 0,
          packId: null,
          supply: item.supply,
          offer: item.offer,
        })),
      };
    },
    placeholderData: (previous) => previous,
  });
  const grid:
    | { ok: true; variants: (PosVariant & GridVariant)[] }
    | { ok: false; message: string }
    | undefined = orderMode ? orderFound : found;
  const gridFetching = orderMode ? orderFetching : isFetching;
  const hasMadeToOrder = cart.some((line) => line.supply === "made_to_order");
  const { data: filters } = useQuery({
    queryKey: ["pos-filters"],
    queryFn: () => listPosFilters(),
    staleTime: 5 * 60_000,
  });

  async function saveReinforce() {
    if (!reinforce?.packId || !session.fairId || reinforceBusy) return;
    const quantity = Number(reinforceQty.replace(",", "."));
    if (!Number.isInteger(quantity) || quantity < 1) {
      setReinforceError("Indique um número inteiro de unidades, por exemplo 5.");
      return;
    }
    setReinforceError(null);
    setReinforceBusy(true);
    const result = await reinforceFairStock({
      data: {
        fairId: session.fairId,
        packId: reinforce.packId,
        quantity,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    setReinforceBusy(false);
    if (!result.ok) {
      setReinforceError(result.message);
      return;
    }
    toast.success("Reforço registrado na banca.");
    setReinforce(null);
    setReinforceQty("");
    await queryClient.invalidateQueries({ queryKey: ["pos-variants"] });
  }

  const subtotal = cart.reduce((sum, line) => {
    const price = parseEurosToCents(line.price);
    return sum + line.quantity * (typeof price === "number" ? price : line.priceCents);
  }, 0);
  const percentValue = discountKind === "percent" ? Number(discount.replace(",", ".")) || 0 : 0;
  const amountValue = discountKind === "amount" ? (parseEurosToCents(discount) ?? 0) : 0;
  const discountCents =
    discountKind === "percent" ? Math.round((subtotal * percentValue) / 100) : amountValue;
  const total = Math.max(subtotal - discountCents, 0);
  const units = cart.reduce((sum, line) => sum + line.quantity, 0);
  const paid = linesTotal(payments);
  const remaining = Math.max(total - paid, 0);
  const cashLine = payments.find((line) => line.method === PaymentMethod.Cash);
  const tendered = cashLine ? parseEurosToCents(cashLine.tendered) : null;
  const cashAmount = cashLine ? parseEurosToCents(cashLine.amount) : null;
  const change =
    typeof tendered === "number" && typeof cashAmount === "number" && tendered > cashAmount
      ? tendered - cashAmount
      : 0;

  const cartById = useMemo(() => new Map(cart.map((line) => [line.id, line.quantity])), [cart]);

  const add = useCallback((variant: GridVariant) => {
    setDone(null);
    setDraft((current) => {
      const existing = current.cart.find((line) => line.id === variant.id);
      return {
        ...current,
        savedAt: Date.now(),
        cart: existing
          ? current.cart.map((line) =>
              line.id === variant.id
                ? { ...line, quantity: Math.min(line.quantity + 1, 999) }
                : line,
            )
          : [
              ...current.cart,
              { ...variant, quantity: 1, price: centsToEurosInput(variant.priceCents) },
            ],
      };
    });
  }, []);

  /** Finds the piece for a code read by the camera, a hardware scanner or a pinned shortcut, and adds it. */
  const addByCode = useCallback(
    async (code: string): Promise<string> => {
      const wanted = code.trim().toLowerCase();
      const result = orderMode
        ? await searchOrderVariants({ data: { search: code.trim() } }).then((r) =>
            r.ok
              ? {
                  ok: true as const,
                  variants: r.variants.map((item): GridVariant => ({
                    id: item.id,
                    sku: item.sku,
                    productName: item.productName,
                    label: item.label,
                    priceCents: item.priceCents,
                    available: item.available ?? 0,
                    supply: item.supply,
                    offer: item.offer,
                  })),
                }
              : r,
          )
        : await searchPosVariants({ data: { sessionId: session.id, search: code.trim() } });
      if (!result.ok) return result.message;
      const exact = result.variants.filter((item) => item.sku.toLowerCase() === wanted);
      const chosen =
        exact.length === 1 ? exact[0] : result.variants.length === 1 ? result.variants[0] : null;
      if (!chosen) {
        return result.variants.length === 0
          ? `Código ${code.trim()} não encontrado${orderMode ? "" : " (ou sem estoque para venda)"}.`
          : `O código ${code.trim()} corresponde a vários artigos. Use a pesquisa.`;
      }
      if (!orderMode && chosen.available <= 0) return `${chosen.productName}: esgotado.`;
      add(chosen);
      return `Adicionado: ${chosen.productName} · ${chosen.label}`;
    },
    [add, orderMode, session.id],
  );

  function toggleFavorite(variant: GridVariant) {
    setFavorites((current) =>
      current.some((item) => item.id === variant.id)
        ? current.filter((item) => item.id !== variant.id)
        : [
            ...current,
            { id: variant.id, sku: variant.sku, name: `${variant.productName} · ${variant.label}` },
          ].slice(-MAX_FAVORITES),
    );
  }

  const setQuantity = (id: string, quantity: number) =>
    patch({
      cart:
        quantity <= 0
          ? cart.filter((line) => line.id !== id)
          : cart.map((line) =>
              line.id === id ? { ...line, quantity: Math.min(quantity, 999) } : line,
            ),
    });

  function putOnHold() {
    if (cart.length === 0) return;
    setHeld((current) => [...current, draft]);
    setDraft(emptyDraft());
    setCartOpen(false);
    toast.info("Venda posta em espera. Não reserva estoque.");
  }

  function resume(index: number) {
    const chosen = held[index];
    if (!chosen) return;
    const rest = held.filter((_, position) => position !== index);
    // The cart being worked on goes to the hold list, so nothing is lost by switching.
    setHeld(cart.length > 0 ? [...rest, draft] : rest);
    setDraft(chosen);
    setHeldOpen(false);
  }

  function startPayment() {
    setError(null);
    setPayments(canPay ? [newLine(centsText(total))] : []);
    setPayOpen(true);
  }

  // Keyboard shortcuts (tablet or computer with a keyboard): / search, F2 charge, F4 put on hold.
  const overlayOpen =
    payOpen || orderOpen || scanOpen || cartOpen || heldOpen || reinforce !== null;
  const shortcuts = useRef({ pay: startPayment, hold: putOnHold });
  shortcuts.current = { pay: startPayment, hold: putOnHold };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (overlayOpen || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "/" && !isTyping(event.target)) {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "F2" && cart.length > 0 && !hasMadeToOrder) {
        event.preventDefault();
        shortcuts.current.pay();
      } else if (event.key === "F4" && cart.length > 0) {
        event.preventDefault();
        shortcuts.current.hold();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlayOpen, cart.length, hasMadeToOrder]);

  function setCashTendered(cents: number | null) {
    setPayments((lines) =>
      lines.map((line) =>
        line.method === PaymentMethod.Cash
          ? { ...line, tendered: cents === null ? "" : centsText(cents) }
          : line,
      ),
    );
  }

  async function confirm() {
    if (busy) return;
    setError(null);
    if (!online) {
      setError("Venda não concluída: sem conexão. O carrinho foi mantido.");
      return;
    }
    if (needsVerification(payments)) {
      setError("Confirme que recebeu o valor (exceto dinheiro).");
      return;
    }

    const parsed = posSaleSchema.safeParse({
      sessionId: session.id,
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
    // Saved before sending: if the tab closes now, the next load verifies this attempt by its key.
    write(draftKey, { ...draft, pending: true, savedAt: Date.now() });
    setDraft((current) => ({ ...current, pending: true }));
    let result: Awaited<ReturnType<typeof createPosSale>>;
    try {
      result = await createPosSale({ data: parsed.data });
    } catch {
      setBusy(false);
      // The same key is kept: repeating returns the sale if it did go through.
      setError("Venda não concluída: não foi possível falar com o servidor. Tente de novo.");
      return;
    }
    setBusy(false);
    if (!result.ok) {
      // A definite answer: the sale did not happen, the same cart can be tried again.
      setDraft((current) => ({ ...current, pending: false }));
      setError(result.message);
      return;
    }

    setDone({ id: result.id, total, change });
    setPayOpen(false);
    setCartOpen(false);
    setDraft(emptyDraft());
    setPayments([]);
    setDueDate("");
    setZeroReason("");
    setSearch("");
  }

  const cartPanel = (
    <div className="flex h-full flex-col gap-3">
      {cart.length === 0 ? (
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
                  onClick={() => setQuantity(line.id, line.quantity - 1)}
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
                  onClick={() => setQuantity(line.id, line.quantity + 1)}
                >
                  <Plus aria-hidden="true" />
                </Button>
                <Input
                  aria-label={`Preço de ${line.label}`}
                  className="w-24"
                  inputMode="decimal"
                  disabled={!canPrice}
                  value={line.price}
                  onChange={(event) =>
                    patch({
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
                  onClick={() => setQuantity(line.id, 0)}
                >
                  <Trash2 aria-hidden="true" />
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

      <CustomerPicker value={customer} onChange={(next) => patch({ customer: next })} optional />

      {canDiscount && cart.length > 0 ? (
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="pos-discount">Desconto</Label>
            <Input
              id="pos-discount"
              inputMode="decimal"
              value={discount}
              onChange={(event) => patch({ discount: event.target.value })}
            />
          </div>
          <Select
            value={discountKind}
            onValueChange={(value) => patch({ discountKind: value as "percent" | "amount" })}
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
        {discountCents > 0 ? (
          <div className="flex justify-between text-sm">
            <dt className="text-muted-foreground">Desconto</dt>
            <dd>−{formatMoney(discountCents)}</dd>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between">
          <dt className="text-muted-foreground">Total</dt>
          <dd className="font-display text-3xl text-foreground" aria-live="polite">
            {formatMoney(total)}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-[auto_1fr] gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={cart.length === 0}
          onClick={putOnHold}
        >
          <Pause aria-hidden="true" />
          Em espera
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={cart.length === 0 || hasMadeToOrder}
          onClick={startPayment}
        >
          <Wallet aria-hidden="true" />
          Cobrar
        </Button>
      </div>
      {hasMadeToOrder ? (
        <p className="text-sm text-muted-foreground">
          Há artigos por produzir: não se vendem diretamente. Crie uma encomenda.
        </p>
      ) : null}
      {canOrder ? (
        <Button
          type="button"
          variant={hasMadeToOrder ? "default" : "outline"}
          size="lg"
          className="w-full"
          disabled={cart.length === 0}
          onClick={() => setOrderOpen(true)}
        >
          <ClipboardList aria-hidden="true" />
          Criar encomenda
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <PosHeader
        title={session.fairName ?? "Venda"}
        subtitle={`${sessionCode(session.number)} · ${session.openerName ?? "Caixa aberta"}`}
        backLabel="Caixa e menu"
      >
        <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
          <Link to="/admin/pos/sales">Vendas</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
          <Link to="/admin/pos/cash">Caixa</Link>
        </Button>
        {wake.supported ? (
          <Button
            type="button"
            variant={keepAwake ? "secondary" : "outline"}
            size="icon"
            aria-pressed={keepAwake}
            aria-label={
              keepAwake
                ? wake.active
                  ? "Tela sempre ligada: ativa. Toque para desativar"
                  : "Tela sempre ligada: solicitada. Toque para desativar"
                : "Manter a tela ligada"
            }
            title="Manter a tela ligada"
            onClick={() => setKeepAwake((current) => !current)}
          >
            <Sun aria-hidden="true" />
          </Button>
        ) : null}
        {held.length > 0 ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setHeldOpen(true)}>
            <Play aria-hidden="true" />
            Espera ({held.length})
          </Button>
        ) : null}
      </PosHeader>

      <div className="grid flex-1 gap-4 p-3 pb-28 sm:p-4 lg:grid-cols-[1fr_24rem] lg:pb-4">
        <section className="space-y-3">
          {done ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-cacto bg-card p-4"
            >
              <Check className="size-6 text-cacto" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground">
                  Venda concluída · {formatMoney(done.total)}
                </p>
                {done.change > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Troco a dar: <strong>{formatMoney(done.change)}</strong>
                  </p>
                ) : null}
                <p className="font-hand text-xl text-argila">Obrigada!</p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/sales/$saleId" params={{ saleId: done.id }} target="_blank">
                  Ver venda
                </Link>
              </Button>
            </div>
          ) : null}

          {orderDone ? (
            <div
              role="status"
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-cacto bg-card p-4"
            >
              <Check className="size-6 text-cacto" aria-hidden="true" />
              <p className="min-w-0 flex-1 font-medium text-foreground">Encomenda criada.</p>
              <Button asChild variant="outline" size="sm">
                <Link
                  to="/admin/orders/$orderId"
                  params={{ orderId: orderDone.id }}
                  target="_blank"
                >
                  Ver encomenda
                </Link>
              </Button>
            </div>
          ) : null}

          {canOrder ? (
            <div role="group" aria-label="Tipo de artigos" className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={orderMode ? "outline" : "default"}
                aria-pressed={!orderMode}
                onClick={() => setOrderMode(false)}
              >
                Venda direta
              </Button>
              <Button
                type="button"
                variant={orderMode ? "default" : "outline"}
                aria-pressed={orderMode}
                onClick={() => setOrderMode(true)}
              >
                Sob encomenda
              </Button>
            </div>
          ) : null}

          <div className="flex items-start gap-2">
            <Input
              ref={searchRef}
              type="search"
              aria-label="Pesquisar artigo"
              placeholder="Pesquisar por nome ou SKU (/)"
              className="flex-1"
              value={search}
              maxLength={80}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                // A hardware scanner types the code and presses Enter: add the piece and get ready for the next.
                if (event.key !== "Enter" || !search.trim()) return;
                event.preventDefault();
                const code = search.trim();
                setSearch("");
                void addByCode(code).then((message) => toast.info(message));
              }}
            />
            {scanSupported ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Ler código com a câmara"
                onClick={() => setScanOpen(true)}
              >
                <ScanBarcode aria-hidden="true" />
              </Button>
            ) : null}
          </div>
          {favorites.length > 0 ? (
            <div
              role="group"
              aria-label="Atalhos"
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              {favorites.map((favorite) => (
                <Button
                  key={favorite.id}
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="shrink-0 rounded-full"
                  onClick={() =>
                    void addByCode(favorite.sku).then((message) => toast.info(message))
                  }
                >
                  <Pin aria-hidden="true" />
                  {favorite.name}
                </Button>
              ))}
            </div>
          ) : null}
          {!orderMode && filters?.ok && filters.filters.length > 0 ? (
            <div
              role="group"
              aria-label="Filtrar por categoria ou coleção"
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              {[{ kind: null, id: "", name: "Todos" }, ...filters.filters].map((item) => {
                const active = item.kind === null ? filter === null : filter?.id === item.id;
                return (
                  <Button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="shrink-0 rounded-full"
                    aria-pressed={active}
                    onClick={() =>
                      setFilter(item.kind === null ? null : { kind: item.kind, id: item.id })
                    }
                  >
                    {item.name}
                  </Button>
                );
              })}
            </div>
          ) : null}
          {session.fairId && !orderMode ? (
            <p className="text-xs text-muted-foreground">
              Só se vende o que está na banca desta feira.
            </p>
          ) : null}
          {grid && !grid.ok ? <p className="text-sm text-destructive">{grid.message}</p> : null}

          <ul
            className={cn(
              "grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4",
              gridFetching && "opacity-70",
            )}
          >
            {grid?.ok && grid.variants.length === 0 ? (
              <li className="col-span-full py-6 text-center text-muted-foreground">
                {orderMode
                  ? "Nenhum artigo encontrado."
                  : "Nenhum artigo encontrado. Só artigos de estoque podem ser vendidos diretamente."}
              </li>
            ) : null}
            {grid?.ok
              ? grid.variants.map((variant) => {
                  const inCart = cartById.get(variant.id) ?? 0;
                  const madeToOrder = variant.supply === "made_to_order";
                  const none = !orderMode && variant.available <= 0;
                  return (
                    <li key={variant.id} className="flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={none}
                        onClick={() => add(variant)}
                        className={cn(
                          "relative flex h-full min-h-28 w-full flex-col justify-between gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                          inCart > 0 ? "border-primary" : "border-border",
                        )}
                      >
                        <span className="block text-sm font-medium leading-snug text-foreground">
                          {variant.sold > 0 ? (
                            <span className="mb-1 block text-xs font-normal text-argila">
                              Vendido {variant.sold} nesta caixa
                            </span>
                          ) : null}
                          {variant.productName}
                          <span className="block font-normal text-muted-foreground">
                            {variant.label}
                          </span>
                        </span>
                        <span className="flex items-end justify-between gap-2">
                          <span className="text-base font-semibold text-foreground">
                            {formatMoney(variant.priceCents)}
                          </span>
                          <span
                            className={cn(
                              "text-xs",
                              !madeToOrder && (none || variant.available <= 2)
                                ? "font-medium text-terracota"
                                : "text-muted-foreground",
                            )}
                          >
                            {madeToOrder
                              ? variant.offer === "custom"
                                ? "Personalizado"
                                : "Por produzir"
                              : none
                                ? "Esgotado"
                                : `Restam ${variant.available}`}
                          </span>
                        </span>
                        {inCart > 0 ? (
                          <span className="absolute -right-1.5 -top-1.5 flex size-7 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
                            {inCart}
                          </span>
                        ) : null}
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="self-start"
                        aria-pressed={favorites.some((item) => item.id === variant.id)}
                        onClick={() => toggleFavorite(variant)}
                      >
                        {favorites.some((item) => item.id === variant.id) ? (
                          <PinOff aria-hidden="true" />
                        ) : (
                          <Pin aria-hidden="true" />
                        )}
                        {favorites.some((item) => item.id === variant.id)
                          ? "Remover atalho"
                          : "Fixar atalho"}
                      </Button>
                      {session.fairId && variant.packId && canReinforce ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="self-start"
                          onClick={() => {
                            setReinforceError(null);
                            setReinforceQty("");
                            setReinforce(variant);
                          }}
                        >
                          <Plus aria-hidden="true" />
                          Reforçar banca
                        </Button>
                      ) : null}
                    </li>
                  );
                })
              : null}
          </ul>
        </section>

        <aside className="hidden h-fit rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-20 lg:block">
          <h2 className="mb-3 font-display text-xl text-foreground">Carrinho</h2>
          {cartPanel}
        </aside>
      </div>

      {/* Phone and small tablet: the cart is a bottom bar that opens a sheet. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <Button
          type="button"
          size="lg"
          className="w-full justify-between"
          disabled={cart.length === 0}
          onClick={() => setCartOpen(true)}
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingCart aria-hidden="true" />
            Carrinho ({units})
          </span>
          <span>{formatMoney(total)}</span>
        </Button>
      </div>

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="max-h-[92dvh] rounded-t-2xl lg:hidden">
          <SheetHeader>
            <SheetTitle className="font-display text-xl">Carrinho</SheetTitle>
            <SheetDescription>Revise os artigos antes de cobrar.</SheetDescription>
          </SheetHeader>
          <div className="mt-3">{cartPanel}</div>
        </SheetContent>
      </Sheet>

      <Sheet open={heldOpen} onOpenChange={setHeldOpen}>
        <SheetContent side="bottom" className="max-h-[80dvh] rounded-t-2xl">
          <SheetHeader>
            <SheetTitle className="font-display text-xl">Vendas em espera</SheetTitle>
            <SheetDescription>
              Ficam neste dispositivo e não reservam stock: a disponibilidade volta a ser validada
              ao concluir.
            </SheetDescription>
          </SheetHeader>
          <ul className="mt-3 space-y-2">
            {held.map((item, index) => (
              <li
                key={item.attempt}
                className="flex items-center gap-3 rounded-xl border border-border p-3"
              >
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-foreground">
                    {item.cart.reduce((sum, line) => sum + line.quantity, 0)} artigo(s)
                    {item.customer ? ` · ${item.customer.name}` : ""}
                  </p>
                  <p className="truncate text-muted-foreground">
                    {item.cart.map((line) => line.productName).join(", ")}
                  </p>
                </div>
                <Button type="button" onClick={() => resume(index)}>
                  Retomar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Descartar venda em espera"
                  onClick={() => setHeld((current) => current.filter((_, i) => i !== index))}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>

      <Dialog open={payOpen} onOpenChange={(open) => !busy && setPayOpen(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Cobrar</DialogTitle>
            <DialogDescription>
              A venda só fica concluída quando o servidor confirmar.
            </DialogDescription>
          </DialogHeader>

          <p className="text-center font-display text-4xl text-foreground" aria-live="polite">
            {formatMoney(total)}
          </p>

          {total === 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="pos-zero">Justificação (venda a zero)</Label>
              <Textarea
                id="pos-zero"
                rows={2}
                maxLength={300}
                value={zeroReason}
                onChange={(event) => setZeroReason(event.target.value)}
              />
            </div>
          ) : canPay ? (
            payments.length === 0 ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayments([newLine(centsText(total))])}
              >
                Receber agora
              </Button>
            ) : (
              <div className="space-y-3">
                {cashLine ? (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">Dinheiro recebido</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" onClick={() => setCashTendered(null)}>
                        Valor certo
                      </Button>
                      {NOTES.map((note) => (
                        <Button
                          key={note}
                          type="button"
                          variant="outline"
                          onClick={() => setCashTendered(note * 100)}
                        >
                          {note} €
                        </Button>
                      ))}
                    </div>
                    {change > 0 ? (
                      <p
                        className="rounded-xl bg-areia-escura p-3 text-center text-lg"
                        aria-live="polite"
                      >
                        Troco a dar: <strong>{formatMoney(change)}</strong>
                      </p>
                    ) : null}
                  </div>
                ) : null}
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

          {total > 0 && remaining > 0 ? (
            <div className="space-y-1.5">
              <DatePickerField
                id="pos-due"
                label={`Por receber ${formatMoney(remaining)}: vencimento`}
                tip={{
                  label: "Sobre o vencimento",
                  content: "Escolha quando espera receber o valor em falta.",
                }}
                value={dueDate}
                onChange={setDueDate}
                clearable
              />
            </div>
          ) : null}

          <FormError message={error} />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setPayOpen(false)}
            >
              Voltar
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={busy || !online}
              onClick={() => void confirm()}
            >
              {busy ? "Concluindo…" : !online ? "Sem conexão" : "Concluir venda"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reinforce !== null}
        onOpenChange={(open) => !reinforceBusy && !open && setReinforce(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Reforçar a banca</DialogTitle>
            <DialogDescription>
              {reinforce
                ? `${reinforce.productName} · ${reinforce.label}: acrescenta unidades à banca desta feira (sai do estoque livre).`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pos-reinforce-qty">Unidades a acrescentar</Label>
            <Input
              id="pos-reinforce-qty"
              inputMode="numeric"
              value={reinforceQty}
              onChange={(event) => setReinforceQty(event.target.value)}
            />
          </div>
          <FormError message={reinforceError} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={reinforceBusy}
              onClick={() => setReinforce(null)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={reinforceBusy} onClick={() => void saveReinforce()}>
              {reinforceBusy ? "Registrando…" : "Reforçar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PosScanner open={scanOpen} onClose={() => setScanOpen(false)} onCode={addByCode} />

      <PosOrderDialog
        session={session}
        lines={cart.map((line) => ({
          id: line.id,
          label: `${line.productName} · ${line.label}`,
          quantity: line.quantity,
          priceCents: line.priceCents,
          price: line.price,
          offer: line.offer ?? Offer.Authorial,
        }))}
        discountCents={discountCents}
        customer={customer}
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        onCreated={(id) => {
          setOrderOpen(false);
          setCartOpen(false);
          setOrderDone({ id });
          setDone(null);
          setDraft(emptyDraft());
          toast.success("Encomenda criada.");
        }}
      />
    </div>
  );
}

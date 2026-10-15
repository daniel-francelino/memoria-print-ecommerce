import { Link } from "@tanstack/react-router";
import { Play, ScanBarcode, ShoppingCart } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { SectionCard } from "@/components/shared/admin/section-card";
import { PosCartPanel } from "@/components/pdv/sell/pos-cart-panel";
import { PosCatalog } from "@/components/pdv/sell/pos-catalog";
import { PosHeader, useOnline } from "@/components/pdv/sell/pos-header";
import { PosHeldSheet } from "@/components/pdv/sell/pos-held-sheet";
import { PosOrderDialog } from "@/components/pdv/sell/pos-order-dialog";
import { PosPayDialog } from "@/components/pdv/sell/pos-pay-dialog";
import { PosReinforceDialog } from "@/components/pdv/sell/pos-reinforce-dialog";
import { PosOrderDone, PosSaleDone } from "@/components/pdv/sell/pos-sale-notices";
import { PosScanner, canScanWithCamera } from "@/components/pdv/sell/pos-scanner";
import { isTyping, maxOf, totalsOf, type GridVariant } from "@/components/pdv/sell/pos-sell-draft";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/shared/ui/sheet";
import { usePosDraft } from "@/hooks/pdv/sell/use-pos-draft";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useWakeLock } from "@/hooks/shared/use-wake-lock";
import { Offer } from "@/lib/erp/catalog/types";
import { searchPosVariants } from "@/lib/pdv/sell/pos.functions";
import { sessionCode, type PosSession, type PosVariant } from "@/lib/pdv/sell/types";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { centsToEurosInput, formatMoney } from "@/lib/shared/format";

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

  const pos = usePosDraft(session.id);
  const { draft, draftRef, held, done, setDone, patch } = pos;
  const { cart, customer } = draft;
  const totals = totalsOf(draft);

  const [search, setSearch] = useState("");
  const [orderMode, setOrderMode] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanSupported, setScanSupported] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderDone, setOrderDone] = useState<{ id: string } | null>(null);
  const [reinforce, setReinforce] = useState<PosVariant | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  useEffect(() => {
    setScanSupported(canScanWithCamera());
  }, []);

  // The screen stays on while selling: it must not lock in the middle of a sale.
  useWakeLock(true);

  const debounced = useDebouncedValue(search.trim(), 250);
  const hasMadeToOrder = cart.some((line) => line.supply === "made_to_order");
  const cartById = useMemo(() => new Map(cart.map((line) => [line.id, line.quantity])), [cart]);

  const openReinforce = useCallback((variant: PosVariant) => setReinforce(variant), []);

  const add = useCallback(
    (variant: GridVariant & { packId?: string | null }) => {
      setDone(null);
      const existing = draftRef.current.cart.find((line) => line.id === variant.id);
      const max = maxOf(variant);
      if ((existing?.quantity ?? 0) >= max) {
        const packId = variant.packId;
        toast.warning(
          max === 0
            ? `${variant.productName}: esgotado.`
            : `Só ${max === 1 ? "resta 1 unidade" : `restam ${max} unidades`} de ${variant.productName} · ${variant.label}.`,
          // At a fair, more units may be in the van: bring them to the stand from here.
          canReinforce && session.fairId && packId && variant.supply === undefined
            ? {
                action: {
                  label: "Reforçar banca",
                  onClick: () => openReinforce({ ...(variant as PosVariant), packId }),
                },
              }
            : undefined,
        );
        return;
      }
      pos.setDraft((current) => {
        const inCart = current.cart.find((line) => line.id === variant.id);
        return {
          ...current,
          savedAt: Date.now(),
          cart: inCart
            ? current.cart.map((line) =>
                line.id === variant.id ? { ...line, quantity: line.quantity + 1 } : line,
              )
            : [
                ...current.cart,
                { ...variant, quantity: 1, price: centsToEurosInput(variant.priceCents) },
              ],
        };
      });
    },
    // `pos.setDraft` and `setDone` are stable setters of React state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canReinforce, session.fairId, openReinforce],
  );

  /** Finds the piece for a code read by the camera or a hardware scanner, and adds it. */
  const addByCode = useCallback(
    async (code: string): Promise<string> => {
      const wanted = code.trim().toLowerCase();
      const result = await searchPosVariants({
        data: { sessionId: session.id, orders: orderMode, search: code.trim(), pageSize: 10 },
      });
      if (!result.ok) return result.message;
      const exact = result.rows.filter((item) => item.sku.toLowerCase() === wanted);
      const chosen =
        exact.length === 1 ? exact[0] : result.rows.length === 1 ? result.rows[0] : null;
      if (!chosen) {
        return result.rows.length === 0
          ? `Código ${code.trim()} não encontrado${orderMode ? "" : " (ou sem estoque para venda)"}.`
          : `O código ${code.trim()} corresponde a vários artigos. Use a pesquisa.`;
      }
      if (!orderMode && chosen.available <= 0) return `${chosen.productName}: esgotado.`;
      add(chosen);
      return `Adicionado: ${chosen.productName} · ${chosen.label}`;
    },
    [add, orderMode, session.id],
  );

  const setQuantity = (id: string, quantity: number) => {
    const line = cart.find((item) => item.id === id);
    const max = line ? maxOf(line) : 999;
    if (line && quantity > max) {
      toast.warning(
        `Só ${max === 1 ? "resta 1 unidade" : `restam ${max} unidades`} de ${line.productName} · ${line.label}.`,
      );
      return;
    }
    patch({
      cart:
        quantity <= 0
          ? cart.filter((item) => item.id !== id)
          : cart.map((item) => (item.id === id ? { ...item, quantity } : item)),
    });
  };

  function hold() {
    if (cart.length === 0) return;
    pos.putOnHold();
    setCartOpen(false);
  }

  const charge = () => setPayOpen(true);

  // Keyboard shortcuts (tablet or computer with a keyboard): / search, F2 charge, F4 put on hold.
  const overlayOpen =
    payOpen || orderOpen || scanOpen || cartOpen || heldOpen || reinforce !== null;
  const shortcuts = useRef({ pay: charge, hold });
  shortcuts.current = { pay: charge, hold };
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

  const cartPanel = (
    <PosCartPanel
      draft={draft}
      totals={totals}
      can={{ price: canPrice, discount: canDiscount, order: canOrder }}
      hasMadeToOrder={hasMadeToOrder}
      actions={{
        patch,
        setQuantity,
        hold,
        charge,
        createOrder: () => setOrderOpen(true),
      }}
    />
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
        {held.length > 0 ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setHeldOpen(true)}>
            <Play aria-hidden="true" />
            Espera ({held.length})
          </Button>
        ) : null}
      </PosHeader>

      <div className="grid flex-1 grid-cols-1 gap-4 p-3 pb-28 sm:p-4 md:grid-cols-[minmax(0,1fr)_22rem] md:pb-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* min-w-0: the scrolling rows (filters, shortcuts) must not widen the page on a phone. */}
        <section className="min-w-0 space-y-3">
          {done ? (
            <PosSaleDone
              done={done}
              onNewSale={() => {
                setDone(null);
                searchRef.current?.focus();
              }}
            />
          ) : null}
          {orderDone ? <PosOrderDone orderId={orderDone.id} /> : null}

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
                aria-label="Ler código com a câmera"
                onClick={() => setScanOpen(true)}
              >
                <ScanBarcode aria-hidden="true" />
              </Button>
            ) : null}
          </div>
          <PosCatalog
            // Each kind of articles keeps its own place in the menu.
            key={orderMode ? "orders" : "sale"}
            session={session}
            orderMode={orderMode}
            search={debounced}
            typing={search.trim() !== debounced}
            onClearSearch={() => {
              setSearch("");
              searchRef.current?.focus();
            }}
            cartById={cartById}
            onAdd={add}
            onReinforce={session.fairId && canReinforce ? openReinforce : undefined}
          />
        </section>

        <SectionCard
          title="Carrinho"
          icon={ShoppingCart}
          padding="sm"
          as="aside"
          className="hidden h-fit md:sticky md:top-20 md:block"
        >
          {cartPanel}
        </SectionCard>
      </div>

      {/* Phone: the cart is a bottom bar that opens a sheet (tablet and computer show it beside the grid). */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        <Button
          type="button"
          size="lg"
          className="w-full justify-between"
          disabled={cart.length === 0}
          onClick={() => setCartOpen(true)}
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingCart aria-hidden="true" />
            Carrinho ({totals.units})
          </span>
          <span>{formatMoney(totals.total)}</span>
        </Button>
      </div>

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[92dvh] overflow-y-auto rounded-t-2xl pb-[max(1.5rem,env(safe-area-inset-bottom))] md:hidden"
        >
          <SheetHeader>
            <SheetTitle className="heading-card">Carrinho</SheetTitle>
            <SheetDescription>Revise os artigos antes de cobrar.</SheetDescription>
          </SheetHeader>
          <div className="mt-3">{cartPanel}</div>
        </SheetContent>
      </Sheet>

      <PosHeldSheet
        open={heldOpen}
        onOpenChange={setHeldOpen}
        held={held}
        onResume={(index) => {
          pos.resume(index);
          setHeldOpen(false);
        }}
        onDiscard={pos.discardHeld}
      />

      <PosPayDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        session={session}
        draft={draft}
        totals={totals}
        can={{ price: canPrice, discount: canDiscount, pay: canPay }}
        online={online}
        markPending={pos.markPending}
        onSold={(sale) => {
          setDone(sale);
          setCartOpen(false);
          pos.reset();
          setSearch("");
        }}
      />

      <PosReinforceDialog
        fairId={session.fairId ?? null}
        variant={reinforce}
        onClose={() => setReinforce(null)}
      />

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
        discountCents={totals.discountCents}
        customer={customer}
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        onCreated={(id) => {
          setOrderOpen(false);
          setCartOpen(false);
          setOrderDone({ id });
          setDone(null);
          pos.reset();
          toast.success("Encomenda criada.");
        }}
      />
    </div>
  );
}

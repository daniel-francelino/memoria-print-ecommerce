import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowUpFromLine, Lock, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { PosHeader } from "@/components/pos/pos-header";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime, formatMoney, parseEurosToCents } from "@/lib/format";
import {
  addPosCashMovement,
  closePosSession,
  getPosSessionTotals,
  listPosSessions,
} from "@/lib/pos/pos.functions";
import { CASH_NOTE_THRESHOLD_CENTS, sessionCode, type PosSession } from "@/lib/pos/types";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/payments/types";

export const Route = createFileRoute("/admin/_app/pos/cash")({
  head: adminHead("Caixa"),
  beforeLoad: ({ context }) => requireAction(context, "pos.use"),
  loader: async () => {
    const sessions = await listPosSessions();
    if (!sessions.ok || !sessions.mine) throw redirect({ to: "/admin/pos" });
    return { session: sessions.mine };
  },
  component: CashPage,
});

function CashPage() {
  const { session } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();

  const { data, refetch } = useQuery({
    queryKey: ["pos-totals", session.id],
    queryFn: () => getPosSessionTotals({ data: { id: session.id } }),
  });
  const totals = data?.ok ? data.totals : null;
  const movements = data?.ok ? data.movements : [];

  const [movement, setMovement] = useState<"supply" | "withdrawal" | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [closing, setClosing] = useState(false);
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState<PosSession | null>(null);

  // A sale sent without an answer (see the sell screen) blocks closing until it is verified.
  const [pendingSale] = useState(() => {
    try {
      const raw = window.localStorage.getItem(`memoria.pos.${session.id}.draft`);
      return raw ? Boolean((JSON.parse(raw) as { pending?: boolean }).pending) : false;
    } catch {
      return false;
    }
  });

  const countedCents = parseEurosToCents(counted);
  // Blind count: the expected cash stays hidden while closing, until the person has counted.
  const showExpected = !closing || revealed || !session.blindCount;
  const difference =
    totals && typeof countedCents === "number" ? countedCents - totals.expectedCashCents : null;

  async function saveMovement() {
    if (!movement || busy) return;
    setError(null);
    const cents = parseEurosToCents(amount);
    if (!cents) {
      setError("Indique um valor superior a zero, por exemplo 10,00.");
      return;
    }
    setBusy(true);
    const result = await addPosCashMovement({
      data: { sessionId: session.id, kind: movement, amountCents: cents, reason },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(movement === "supply" ? "Suprimento registado." : "Sangria registada.");
    setMovement(null);
    setAmount("");
    setReason("");
    await refetch();
  }

  async function closeSession() {
    if (busy) return;
    setError(null);
    if (typeof countedCents !== "number") {
      setError("Indique o numerário contado, por exemplo 45,00.");
      return;
    }
    setBusy(true);
    const result = await closePosSession({
      data: { sessionId: session.id, countedCents, ...(note.trim() ? { note: note.trim() } : {}) },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const fresh = await listPosSessions();
    setClosed(fresh.ok ? (fresh.sessions.find((item) => item.id === session.id) ?? null) : null);
    setClosing(false);
    toast.success("Caixa fechada.");
    await router.invalidate();
  }

  if (closed) {
    const item = closed;
    return (
      <div className="min-h-dvh">
        <PosHeader title="Caixa fechada" backTo="/admin/pos" backLabel="Voltar ao PDV" />
        <main className="mx-auto max-w-xl space-y-4 p-4">
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="font-display text-2xl text-foreground">
              {item ? sessionCode(item.number) : "Caixa"} fechada
            </h2>
            {item ? (
              <dl className="space-y-2">
                <Row label="Esperado" value={formatMoney(item.expectedCashCents ?? 0)} />
                <Row label="Contado" value={formatMoney(item.countedCashCents ?? 0)} />
                <Row
                  label="Diferença"
                  value={formatMoney(item.differenceCents ?? 0)}
                  strong
                  warn={(item.differenceCents ?? 0) !== 0}
                />
                <Row
                  label="Vendas"
                  value={`${item.salesCount} · ${formatMoney(item.salesCents)}`}
                />
              </dl>
            ) : null}
            <Button
              className="w-full"
              size="lg"
              onClick={() => void navigate({ to: "/admin/pos" })}
            >
              Concluir
            </Button>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <PosHeader
        title="Caixa"
        subtitle={`${sessionCode(session.number)} · aberta ${formatDateTime(session.openedAt)}`}
        backTo="/admin/pos/sell"
        backLabel="Voltar à venda"
      />

      <main className="mx-auto max-w-xl space-y-4 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-display text-xl text-foreground">Resumo</h2>
          {data && !data.ok ? (
            <p role="alert" className="text-destructive">
              {data.message}
            </p>
          ) : null}
          {totals ? (
            <dl className="space-y-2">
              <Row label="Fundo de maneio" value={formatMoney(session.openingFloatCents)} />
              <Row
                label="Numerário recebido (líquido de trocos)"
                value={formatMoney(totals.cashCents)}
              />
              <Row label="Suprimentos" value={formatMoney(totals.suppliesCents)} />
              <Row label="Sangrias" value={`−${formatMoney(totals.withdrawalsCents)}`} />
              {showExpected ? (
                <Row
                  label="Numerário esperado"
                  value={formatMoney(totals.expectedCashCents)}
                  strong
                />
              ) : (
                <Row label="Numerário esperado" value="Escondido até contar" />
              )}
              <div className="border-t border-border pt-2" />
              <Row
                label="Vendas"
                value={`${totals.salesCount} · ${formatMoney(totals.salesCents)}`}
              />
              {Object.entries(totals.byMethod).map(([method, cents]) => (
                <Row
                  key={method}
                  label={paymentMethodLabels[method as PaymentMethod] ?? method}
                  value={formatMoney(cents)}
                />
              ))}
            </dl>
          ) : (
            <p className="text-muted-foreground">A calcular…</p>
          )}
        </section>

        <section className="grid gap-2 sm:grid-cols-2">
          <Button type="button" variant="outline" size="lg" onClick={() => setMovement("supply")}>
            <ArrowDownToLine aria-hidden="true" />
            Suprimento
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setMovement("withdrawal")}
          >
            <ArrowUpFromLine aria-hidden="true" />
            Sangria
          </Button>
        </section>

        {movements.length > 0 ? (
          <section className="space-y-2">
            <h2 className="font-display text-lg text-foreground">Movimentos</h2>
            <ul className="space-y-2">
              {movements.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 text-sm"
                >
                  <span>
                    {item.kind === "supply" ? "Suprimento" : "Sangria"}: {item.reason}
                    <span className="block text-xs text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </span>
                  </span>
                  <span>
                    {item.kind === "supply" ? "+" : "−"}
                    {formatMoney(item.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {pendingSale ? (
          <p role="alert" className="rounded-xl border border-terracota bg-card p-3 text-sm">
            Há uma venda por confirmar. Abra o ecrã de venda para a verificar antes de fechar a
            caixa.
          </p>
        ) : null}

        <div className="grid gap-2 sm:grid-cols-2">
          <Button asChild variant="outline" size="lg">
            <Link to="/admin/pos/sell">
              <ShoppingCart aria-hidden="true" />
              Voltar a vender
            </Link>
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={pendingSale}
            onClick={() => {
              setError(null);
              setClosing(true);
            }}
          >
            <Lock aria-hidden="true" />
            Fechar caixa
          </Button>
        </div>
      </main>

      <Dialog open={movement !== null} onOpenChange={(open) => !busy && !open && setMovement(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">
              {movement === "supply" ? "Suprimento" : "Sangria"}
            </DialogTitle>
            <DialogDescription>
              {movement === "supply"
                ? "Entra numerário na caixa, por exemplo mais troco."
                : "Sai numerário da caixa, por exemplo levar dinheiro para casa."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="mv-amount">Valor (€)</Label>
            <Input
              id="mv-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mv-reason">Motivo</Label>
            <Input
              id="mv-reason"
              maxLength={200}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setMovement(null)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void saveMovement()}>
              {busy ? "A guardar…" : "Registar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={closing} onOpenChange={(open) => !busy && setClosing(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Fechar caixa</DialogTitle>
            <DialogDescription>
              Conte o numerário que tem na caixa. Depois de fechada, a caixa não se altera.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="close-counted">Numerário contado (€)</Label>
            <Input
              id="close-counted"
              inputMode="decimal"
              value={counted}
              onChange={(event) => {
                setCounted(event.target.value);
                setRevealed(false);
              }}
            />
          </div>
          {difference !== null && showExpected ? (
            <p
              className={
                difference === 0
                  ? "rounded-xl bg-areia-escura p-3 text-center"
                  : "rounded-xl bg-areia-escura p-3 text-center text-terracota"
              }
              aria-live="polite"
            >
              Diferença: <strong>{formatMoney(difference)}</strong>
            </p>
          ) : typeof countedCents === "number" ? (
            <Button type="button" variant="outline" onClick={() => setRevealed(true)}>
              Ver a diferença
            </Button>
          ) : null}
          {difference !== null &&
          Math.abs(difference) > CASH_NOTE_THRESHOLD_CENTS &&
          showExpected ? (
            <div className="space-y-1.5">
              <Label htmlFor="close-note">Nota (obrigatória acima de 2 €)</Label>
              <Textarea
                id="close-note"
                rows={2}
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          ) : null}
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setClosing(false)}
            >
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void closeSession()}>
              {busy ? "A fechar…" : "Fechar caixa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  warn,
}: {
  label: string;
  value: string;
  strong?: boolean;
  warn?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={`${strong ? "text-lg font-semibold" : ""} ${warn ? "text-terracota" : "text-foreground"}`}
      >
        {value}
      </dd>
    </div>
  );
}

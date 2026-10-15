import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Banknote,
  ClipboardList,
  Lock,
  Save,
  ShoppingCart,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { MoneyField, TextField } from "@/components/shared/admin/form-fields";
import { PosHeader } from "@/components/pdv/sell/pos-header";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Textarea } from "@/components/shared/ui/textarea";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import {
  addPosCashMovement,
  closePosSession,
  getPosSessionTotals,
  listPosSessions,
} from "@/lib/pdv/sell/pos.functions";
import { CASH_NOTE_THRESHOLD_CENTS, sessionCode, type PosSession } from "@/lib/pdv/sell/types";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/erp/payments/types";
import { z } from "zod";
import { readStored } from "@/lib/shared/stored";

export const Route = createFileRoute("/admin/_app/(pdv)/pos/cash")({
  head: adminHead("Caixa"),
  beforeLoad: ({ context }) => requireAction(context, "pos.use"),
  loader: async () => {
    const sessions = await listPosSessions();
    if (!sessions.ok || !sessions.mine) throw redirect({ to: "/admin/pos" });
    return { session: sessions.mine };
  },
  pendingMs: 150,
  pendingComponent: CashSkeleton,
  component: CashPage,
});

/** The shape of the page while the session loads: the summary rows and the four buttons. */
function CashSkeleton() {
  return (
    <div className="min-h-dvh" role="status" aria-busy="true" aria-label="Carregando o caixa">
      <div className="space-y-2 border-b border-border p-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-56 max-w-full" />
      </div>
      <div className="mx-auto max-w-xl space-y-4 p-4">
        <SummarySkeleton />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full rounded-md" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The rows of the summary while the totals are calculated. */
function SummaryRowsSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Calculando o resumo">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <Skeleton className="h-7 w-32" />
      <SummaryRowsSkeleton />
    </div>
  );
}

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
    return (
      readStored(
        `memoria.pos.${session.id}.draft`,
        z.object({ pending: z.boolean().optional() }).passthrough(),
        {},
      ).pending === true
    );
  });

  const countedCents = parseEurosToCents(counted);
  // Blind count: the expected cash (and the cash taken, from which it could be worked out) stays hidden
  // on this page; while closing it shows only after the person has counted and asked to see it.
  const showExpected = !session.blindCount || (closing && revealed);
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
    let result: Awaited<ReturnType<typeof addPosCashMovement>>;
    try {
      result = await addPosCashMovement({
        data: { sessionId: session.id, kind: movement, amountCents: cents, reason },
      });
    } catch {
      setError("Não foi possível falar com o servidor. Verifique sua conexão e tente de novo.");
      return;
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(movement === "supply" ? "Suprimento registrado." : "Sangria registrada.");
    setMovement(null);
    setAmount("");
    setReason("");
    await refetch();
  }

  async function closeSession() {
    if (busy) return;
    setError(null);
    if (typeof countedCents !== "number") {
      setError("Indique o dinheiro contado, por exemplo 45,00.");
      return;
    }
    setBusy(true);
    let result: Awaited<ReturnType<typeof closePosSession>>;
    try {
      result = await closePosSession({
        data: {
          sessionId: session.id,
          countedCents,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
    } catch {
      setBusy(false);
      setError("Não foi possível falar com o servidor. A caixa continua aberta: tente de novo.");
      return;
    }
    if (!result.ok) {
      setBusy(false);
      setError(result.message);
      return;
    }
    const fresh = await listPosSessions().catch(() => null);
    setBusy(false);
    setClosed(
      fresh?.ok ? (fresh.sessions.find((item) => item.id === session.id) ?? session) : session,
    );
    setClosing(false);
    toast.success("Caixa fechada.");
    await router.invalidate();
  }

  if (closed) {
    const item = closed;
    return (
      <div className="min-h-dvh">
        <PosHeader title="Caixa fechada" backTo="/admin/pos" backLabel="Voltar ao PDV" />
        <div className="mx-auto max-w-xl space-y-4 p-4">
          <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <h2 className="heading-section text-foreground">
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
        </div>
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

      <div className="mx-auto max-w-xl space-y-4 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 heading-card text-foreground">
            <ClipboardList className="size-5 text-muted-foreground" aria-hidden="true" />
            Resumo
          </h2>
          {data && !data.ok ? (
            <p role="alert" className="text-destructive">
              {data.message}
            </p>
          ) : null}
          {totals ? (
            <dl className="space-y-2">
              <Row label="Troco inicial" value={formatMoney(session.openingFloatCents)} />
              {session.blindCount ? null : (
                <Row
                  label="Dinheiro recebido (líquido de trocos)"
                  value={formatMoney(totals.cashCents)}
                />
              )}
              <Row label="Suprimentos" value={formatMoney(totals.suppliesCents)} />
              <Row
                label="Sangrias"
                value={
                  totals.withdrawalsCents > 0
                    ? `−${formatMoney(totals.withdrawalsCents)}`
                    : formatMoney(0)
                }
              />
              {showExpected ? (
                <Row
                  label="Dinheiro esperado"
                  value={formatMoney(totals.expectedCashCents)}
                  strong
                />
              ) : (
                <Row label="Dinheiro esperado" value="Escondido até contar no fecho" />
              )}
              <div className="border-t border-border pt-2" />
              <Row
                label="Vendas"
                value={`${totals.salesCount} · ${formatMoney(totals.salesCents)}`}
              />
              {Object.entries(totals.byMethod)
                .filter(([method]) => !(session.blindCount && method === "cash"))
                .map(([method, cents]) => (
                  <Row
                    key={method}
                    label={paymentMethodLabels[method as PaymentMethod] ?? method}
                    value={formatMoney(cents)}
                  />
                ))}
              {session.blindCount ? (
                <p className="text-xs text-muted-foreground">
                  Contagem às cegas: o dinheiro esperado só aparece no fecho, depois de contar.
                </p>
              ) : null}
            </dl>
          ) : (
            <SummaryRowsSkeleton />
          )}
        </section>

        <section className="grid gap-2 sm:grid-cols-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setError(null);
              setMovement("supply");
            }}
          >
            <ArrowDownToLine aria-hidden="true" />
            Suprimento
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setError(null);
              setMovement("withdrawal");
            }}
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
            Há uma venda por confirmar. Abra a tela de venda para a verificar antes de fechar a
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
      </div>

      <Dialog open={movement !== null} onOpenChange={(open) => !busy && !open && setMovement(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 heading-card">
              <Banknote className="size-5 text-muted-foreground" aria-hidden="true" />
              {movement === "supply" ? "Suprimento" : "Sangria"}
            </DialogTitle>
            <DialogDescription>
              {movement === "supply"
                ? "Entra dinheiro na caixa, por exemplo mais troco."
                : "Sai dinheiro da caixa, por exemplo levar dinheiro para casa."}
            </DialogDescription>
          </DialogHeader>
          <MoneyField
            id="mv-amount"
            label="Valor "
            required
            value={amount}
            onValueChange={setAmount}
            disabled={busy}
          />
          <TextField
            id="mv-reason"
            label="Motivo"
            required
            value={reason}
            onValueChange={setReason}
            maxLength={200}
            disabled={busy}
          />
          <FormError message={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setMovement(null)}
            >
              <ArrowLeft aria-hidden="true" /> Voltar{" "}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void saveMovement()}>
              <Save aria-hidden="true" />
              {busy ? "Salvando…" : "Registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={closing} onOpenChange={(open) => !busy && setClosing(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 heading-card">
              <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
              Fechar caixa
            </DialogTitle>
            <DialogDescription>
              Conte o dinheiro que tem na caixa. Depois de fechada, a caixa não se altera.
            </DialogDescription>
          </DialogHeader>
          <MoneyField
            id="close-counted"
            label="Dinheiro contado "
            required
            value={counted}
            onValueChange={(next) => {
              setCounted(next);
              setRevealed(false);
            }}
            disabled={busy}
          />
          {difference !== null && showExpected ? (
            <p
              className={
                difference === 0
                  ? "rounded-xl bg-areia-escura p-3 text-center"
                  : "rounded-xl bg-areia-escura p-3 text-center text-terracota-escura"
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
              <ArrowLeft aria-hidden="true" /> Voltar{" "}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void closeSession()}>
              <Lock aria-hidden="true" />
              {busy ? "Fechando…" : "Fechar caixa"}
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
        className={`${strong ? "text-lg font-semibold" : ""} ${warn ? "text-terracota-escura" : "text-foreground"}`}
      >
        {value}
      </dd>
    </div>
  );
}

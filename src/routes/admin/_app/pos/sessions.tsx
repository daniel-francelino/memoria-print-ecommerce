import { createFileRoute, useRouter } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { PosHeader } from "@/components/pos/pos-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime, formatMoney } from "@/lib/format";
import { listPosSessions, reopenPosSession } from "@/lib/pos/pos.functions";
import { sessionCode, type PosSession, PosSessionStatus } from "@/lib/pos/types";

export const Route = createFileRoute("/admin/_app/pos/sessions")({
  head: adminHead("Sessões de caixa"),
  beforeLoad: ({ context }) => requireAction(context, "pos.manage_sessions"),
  loader: async () => ({ sessions: await listPosSessions() }),
  component: SessionsPage,
});

function SessionsPage() {
  const { sessions } = Route.useLoaderData();
  const router = useRouter();
  const [target, setTarget] = useState<PosSession | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reopen() {
    if (!target || busy) return;
    setError(null);
    setBusy(true);
    const result = await reopenPosSession({ data: { sessionId: target.id, reason } });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Caixa reaberta.");
    setTarget(null);
    setReason("");
    await router.invalidate();
  }

  return (
    <div className="min-h-dvh">
      <PosHeader title="Sessões de caixa" backTo="/admin/pos" backLabel="Voltar ao PDV" />
      <main className="mx-auto max-w-3xl space-y-3 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {!sessions.ok ? (
          <p role="alert" className="text-destructive">
            {sessions.message}
          </p>
        ) : sessions.sessions.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">Ainda não há sessões de caixa.</p>
        ) : (
          <ul className="space-y-2">
            {sessions.sessions.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">
                    {sessionCode(item.number)}
                    {item.fairName ? ` · ${item.fairName}` : ""}{" "}
                    <Badge
                      variant={item.status === PosSessionStatus.Open ? "default" : "secondary"}
                    >
                      {item.status === PosSessionStatus.Open ? "Aberta" : "Fechada"}
                    </Badge>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {item.openerName ?? "Sem nome"} · {formatDateTime(item.openedAt)}
                    {item.closedAt ? ` → ${formatDateTime(item.closedAt)}` : ""}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {item.salesCount} venda(s) · {formatMoney(item.salesCents)} · fundo{" "}
                    {formatMoney(item.openingFloatCents)}
                    {item.reopenedCount > 0 ? ` · reaberta ${item.reopenedCount}×` : ""}
                  </p>
                </div>
                {item.status === PosSessionStatus.Closed ? (
                  <div className="text-right text-sm">
                    <p>
                      Esperado {formatMoney(item.expectedCashCents ?? 0)} · contado{" "}
                      {formatMoney(item.countedCashCents ?? 0)}
                    </p>
                    <p
                      className={
                        (item.differenceCents ?? 0) === 0
                          ? "text-muted-foreground"
                          : "font-medium text-terracota"
                      }
                    >
                      Diferença {formatMoney(item.differenceCents ?? 0)}
                    </p>
                  </div>
                ) : null}
                {item.status === PosSessionStatus.Closed ? (
                  <Button type="button" variant="outline" onClick={() => setTarget(item)}>
                    <RotateCcw aria-hidden="true" />
                    Reabrir
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </main>

      <Dialog open={target !== null} onOpenChange={(open) => !busy && !open && setTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Reabrir caixa</DialogTitle>
            <DialogDescription>
              O fecho é apagado e volta a ser calculado quando a caixa for fechada de novo. A
              reabertura fica registrada com o motivo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reopen-reason">Motivo</Label>
            <Textarea
              id="reopen-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setTarget(null)}>
              Cancelar
            </Button>
            <Button type="button" disabled={busy} onClick={() => void reopen()}>
              {busy ? "Reabrindo…" : "Reabrir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

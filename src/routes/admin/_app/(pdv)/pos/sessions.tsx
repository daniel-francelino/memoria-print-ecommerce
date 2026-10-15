import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, LockOpen, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { PosHeader } from "@/components/pdv/sell/pos-header";
import { Badge } from "@/components/shared/ui/badge";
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
import { Textarea } from "@/components/shared/ui/textarea";
import { requireAction } from "@/lib/shared/auth/guards";
import { PosPageSkeleton } from "@/components/pdv/sell/pos-skeleton";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { listPosSessionHistory, reopenPosSession } from "@/lib/pdv/sell/pos.functions";
import { sessionCode, type PosSession, PosSessionStatus } from "@/lib/pdv/sell/types";

const PAGE_SIZE = 20;

export const Route = createFileRoute("/admin/_app/(pdv)/pos/sessions")({
  head: adminHead("Sessões de caixa"),
  beforeLoad: ({ context }) => requireAction(context, "pos.manage_sessions"),
  pendingMs: 150,
  pendingComponent: PosPageSkeleton,
  component: SessionsPage,
});

function SessionsPage() {
  const [page, setPage] = useState(1);
  const {
    data: sessions,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["pos-session-history", page],
    queryFn: () => listPosSessionHistory({ data: { page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });
  const [target, setTarget] = useState<PosSession | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reopen() {
    if (!target || busy) return;
    setError(null);
    setBusy(true);
    let result: Awaited<ReturnType<typeof reopenPosSession>>;
    try {
      result = await reopenPosSession({ data: { sessionId: target.id, reason } });
    } catch {
      setError("Não foi possível falar com o servidor. Tente de novo.");
      return;
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Caixa reaberta.");
    setTarget(null);
    setReason("");
    await refetch();
  }

  return (
    <div className="min-h-dvh">
      <PosHeader title="Sessões de caixa" backTo="/admin/pos" backLabel="Voltar ao PDV" />
      <div className="mx-auto max-w-3xl space-y-3 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {isLoading ? (
          <ListSkeleton rows={4} height="h-24" />
        ) : !sessions?.ok ? (
          <EmptyState
            title="Não foi possível carregar as sessões"
            description={sessions?.message ?? "Tente novamente."}
            action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
          />
        ) : sessions.total === 0 ? (
          <EmptyState title="Ainda não há sessões de caixa" />
        ) : (
          <ul className="space-y-2" aria-busy={isFetching}>
            {sessions.rows.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div className="min-w-0 flex-1">
                  {/* A div: the badge renders a div, which cannot sit inside a paragraph. */}
                  <div className="font-medium text-foreground">
                    {sessionCode(item.number)}
                    {item.fairName ? ` · ${item.fairName}` : ""}{" "}
                    <Badge
                      variant={item.status === PosSessionStatus.Open ? "default" : "secondary"}
                    >
                      {item.status === PosSessionStatus.Open ? "Aberta" : "Fechada"}
                    </Badge>
                  </div>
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
        {sessions?.ok && sessions.total > 0 ? (
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={sessions.total}
            onPageChange={setPage}
            disabled={isFetching}
          />
        ) : null}
      </div>

      <Dialog open={target !== null} onOpenChange={(open) => !busy && !open && setTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-xl">
              <LockOpen className="size-5 text-muted-foreground" aria-hidden="true" />
              Reabrir caixa
            </DialogTitle>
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
              <ArrowLeft aria-hidden="true" /> Voltar{" "}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void reopen()}>
              <LockOpen aria-hidden="true" />
              {busy ? "Reabrindo…" : "Reabrir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

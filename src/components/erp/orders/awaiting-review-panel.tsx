import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { CircleCheck, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { resolveAwaitingSchema } from "@/lib/erp/orders/awaiting-schemas";
import {
  AWAITING_REASON_MAX,
  AWAITING_REASON_MIN,
  reviewKindLabels,
  type AwaitingReview,
} from "@/lib/erp/orders/awaiting-types";
import { listAwaitingReviews, resolveAwaitingReview } from "@/lib/erp/orders/awaiting.functions";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const LOAD_ERROR = "Não foi possível carregar os pagamentos em revisão.";

export function AwaitingReviewPanel() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [resolving, setResolving] = useState<AwaitingReview | null>(null);
  const query = useQuery({
    queryKey: [QueryKey.AwaitingReviews],
    queryFn: () => listAwaitingReviews(),
  });

  const rows = query.data?.ok ? query.data.rows : [];
  const canResolve = query.data?.ok ? query.data.canResolve : false;
  const failure = query.isError
    ? LOAD_ERROR
    : query.data && !query.data.ok
      ? query.data.message
      : null;

  return (
    <SectionCard
      title="Pagamentos em revisão"
      icon={ShieldAlert}
      tip={{
        label: "Sobre os pagamentos em revisão",
        content:
          "Pagamentos recebidos que não puderam confirmar a encomenda: pagamento tardio, valor ou moeda diferentes, ou falha ao confirmar. O reembolso é proposto e feito depois, em Pagamentos.",
      }}
    >
      <ReviewBody
        pending={query.isPending}
        failure={failure}
        onRetry={() => void query.refetch()}
        rows={rows}
        canResolve={canResolve}
        onResolve={setResolving}
      />
      <ReasonDialog
        open={resolving !== null}
        onOpenChange={(open) => !open && setResolving(null)}
        icon={CircleCheck}
        title={`Resolver ${resolving?.orderCode ?? ""}?`}
        description="A encomenda deixa de aguardar pagamento e fica como falhada. O dinheiro recebido não muda: reembolse depois em Pagamentos e feche a exceção."
        confirmLabel="Resolver"
        minLength={AWAITING_REASON_MIN}
        maxLength={AWAITING_REASON_MAX}
        destructive={false}
        onSubmit={async (reason) => {
          if (!resolving) return false;
          const parsed = resolveAwaitingSchema.safeParse({
            checkoutId: resolving.checkoutId,
            reason,
          });
          if (!parsed.success) return parsed.error.issues[0]?.message ?? "Indique o motivo.";
          const result = await resolveAwaitingReview({ data: parsed.data });
          if (!result.ok) return result.message;
          toast.success("Pagamento em revisão resolvido.");
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: [QueryKey.AwaitingReviews] }),
            queryClient.invalidateQueries({ queryKey: [QueryKey.AwaitingOrders] }),
            router.invalidate(),
          ]);
          return null;
        }}
      >
        {resolving ? (
          <p className="text-sm text-muted-foreground">
            {[resolving.buyerName, resolving.buyerEmail].filter(Boolean).join(" · ") ||
              reviewKindLabels[resolving.kind]}
          </p>
        ) : null}
      </ReasonDialog>
    </SectionCard>
  );
}

function ReviewBody({
  pending,
  failure,
  onRetry,
  rows,
  canResolve,
  onResolve,
}: {
  pending: boolean;
  failure: string | null;
  onRetry: () => void;
  rows: AwaitingReview[];
  canResolve: boolean;
  onResolve: (row: AwaitingReview) => void;
}) {
  if (failure) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        <p className="text-destructive">{failure}</p>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (pending) {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum pagamento em revisão.</p>;
  }
  return (
    <ul className="space-y-2">
      {rows.map((item) => (
        <li
          key={item.exceptionId}
          className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium text-foreground">
              <Link
                to="/admin/orders/$orderId"
                params={{ orderId: item.orderId }}
                className="text-azul underline-offset-4 hover:underline"
              >
                {item.orderNumber ?? item.orderCode}
              </Link>{" "}
              · {reviewKindLabels[item.kind]}
            </p>
            <p className="text-xs text-muted-foreground">
              {[
                item.buyerName,
                item.buyerEmail,
                `Total ${formatMoney(item.totalCents, item.currency)}`,
                item.receivedCents !== null
                  ? `Recebido ${formatMoney(item.receivedCents, item.currency)}`
                  : null,
                formatDateTime(item.openedAt),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {canResolve ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => onResolve(item)}
            >
              <CircleCheck aria-hidden="true" />
              Resolver
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

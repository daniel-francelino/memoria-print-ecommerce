import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { Button } from "@/components/shared/ui/button";
import { listPaymentExceptions, resolvePaymentException } from "@/lib/erp/payments/links.functions";
import { resolveExceptionSchema } from "@/lib/erp/payments/schemas";
import {
  paymentExceptionKindLabels,
  paymentExceptionReasonLabels,
  type PaymentExceptionRow,
} from "@/lib/erp/payments/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const EXCEPTION_NOTE_MAX = 1000;
const NO_ACCOUNT_LABEL = "Sem conta associada";
const LOAD_ERROR = "Não foi possível carregar as exceções de pagamento.";

export function PaymentExceptionsList({ receivableId }: { receivableId?: string }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [resolving, setResolving] = useState<string | null>(null);

  const query = useQuery({
    queryKey: [QueryKey.PaymentExceptions, receivableId ?? null],
    queryFn: () => listPaymentExceptions({ data: { receivableId } }),
  });

  const rows = query.data?.ok ? query.data.rows : [];
  const failure = query.isError
    ? LOAD_ERROR
    : query.data && !query.data.ok
      ? query.data.message
      : null;

  return (
    <>
      <ExceptionsBody
        pending={query.isPending}
        failure={failure}
        onRetry={() => void query.refetch()}
        rows={rows}
        canResolve={can(auth, Action.Payments.Resolve)}
        onResolve={setResolving}
      />
      <ReasonDialog
        open={resolving !== null}
        onOpenChange={(open) => !open && setResolving(null)}
        icon={CircleCheck}
        title="Resolver exceção de pagamento"
        description="Registra que a equipe tratou este caso. Não altera os valores da conta nem encerra uma disputa: isso segue o seu próprio caminho."
        confirmLabel="Resolver"
        minLength={3}
        maxLength={EXCEPTION_NOTE_MAX}
        destructive={false}
        onSubmit={async (resolution) => {
          if (!resolving) return false;
          const parsed = resolveExceptionSchema.safeParse({ exceptionId: resolving, resolution });
          if (!parsed.success) return parsed.error.issues[0]?.message ?? "Indique o motivo.";
          const result = await resolvePaymentException({ data: parsed.data });
          if (!result.ok) return result.message;
          toast.success("Exceção resolvida.");
          await queryClient.invalidateQueries({ queryKey: [QueryKey.PaymentExceptions] });
          await queryClient.invalidateQueries({ queryKey: [QueryKey.PaymentGatewayIndicator] });
          return null;
        }}
      />
    </>
  );
}

function ExceptionsBody({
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
  rows: PaymentExceptionRow[];
  canResolve: boolean;
  onResolve: (id: string) => void;
}) {
  if (failure) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p className="text-destructive">{failure}</p>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (pending) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhuma exceção de dinheiro em aberto.</p>;
  }
  return (
    <ul className="space-y-2">
      {rows.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
        >
          <span className="flex items-start gap-2 text-foreground">
            <ShieldAlert className="mt-0.5 size-4 text-terracota" aria-hidden="true" />
            <span>
              {paymentExceptionKindLabels[item.kind]}
              <span className="block text-xs text-muted-foreground">
                {[
                  item.reason ? paymentExceptionReasonLabels[item.reason] : null,
                  item.receivableId
                    ? [item.customerName, item.orderNumber ?? item.saleNumber]
                        .filter(Boolean)
                        .join(" · ")
                    : NO_ACCOUNT_LABEL,
                  formatDateTime(item.createdAt),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </span>
          {canResolve ? (
            <Button type="button" size="sm" variant="outline" onClick={() => onResolve(item.id)}>
              <CircleCheck aria-hidden="true" />
              Resolver
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

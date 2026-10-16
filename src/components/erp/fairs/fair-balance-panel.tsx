import { useQuery } from "@tanstack/react-query";
import {
  CheckCheck,
  CircleCheck,
  ClipboardList,
  HandCoins,
  Hourglass,
  type LucideIcon,
  PackageMinus,
  Receipt,
  Scale,
  ShoppingBag,
  Sigma,
  Tent,
  TrendingUp,
} from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { BalancePendingBadge } from "@/components/erp/fairs/fair-status-badge";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { closeFairBalance, getFairBalance } from "@/lib/erp/fairs/fairs.functions";
import { type FairDetail, FairStatus } from "@/lib/erp/fairs/types";
import { formatDate, formatDateTime, formatMoney } from "@/lib/shared/format";
import { CostState } from "@/lib/erp/reports/types";
import { Section } from "./fair-panels-shared";
import { useRun } from "@/hooks/shared/use-run";
import { QueryKey } from "@/lib/shared/query-keys";

function Fig({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  note?: string | undefined;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-argila">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-foreground">{value}</dd>
        {note ? <dd className="text-xs text-muted-foreground">{note}</dd> : null}
      </div>
    </div>
  );
}

export function FairBalancePanel({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const { busy, run } = useRun();
  const { data, isLoading } = useQuery({
    queryKey: [QueryKey.FairBalance, fair.id, fair.version, fair.packing],
    queryFn: () => getFairBalance({ data: { id: fair.id } }),
  });

  if (isLoading) return <ListSkeleton rows={3} height="h-16" />;
  if (!data?.ok)
    return (
      <p className="text-sm text-destructive">
        {data?.message ?? "Não foi possível calcular o balanço."}
      </p>
    );
  const b = data.balance;

  const pendingStock = fair.packing.some((item) => item.atFair > 0);

  return (
    <Section
      title="Balanço"
      icon={Scale}
      {...(b.commercial
        ? {
            tip: {
              label: "Sobre o balanço",
              content: `Toda a edição, mesmo vendas registradas fora dos dias da banca. Calculado em ${formatDateTime(b.generatedAt)}; valores posteriores continuam atualizando esta vista.`,
            },
          }
        : {})}
    >
      {!b.commercial ? (
        <EmptyState
          icon={Scale}
          title="Sem acesso aos valores"
          description="Sem permissão para ver os valores comerciais desta feira."
        />
      ) : (
        <>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Fig
              icon={ShoppingBag}
              label="Vendas líquidas"
              value={formatMoney(b.sales.netCents)}
              note={`${b.sales.count} venda(s) · ${b.sales.units} un.`}
            />
            <Fig
              icon={Tent}
              label="Durante o evento (banca)"
              value={formatMoney(b.sales.duringEventCents)}
              note={`${b.sales.duringEventCount} venda(s); não é o resultado completo`}
            />
            <Fig
              icon={ClipboardList}
              label="Posteriores de encomendas"
              value={formatMoney(b.sales.fromOrdersCents)}
              note={`${b.sales.fromOrdersCount} venda(s)`}
            />
            {b.openOrders ? (
              <Fig
                icon={Hourglass}
                label="Encomendas em andamento"
                value={String(b.openOrders.count)}
                note={`${formatMoney(b.openOrders.agreedCents)} — ainda não são vendas`}
              />
            ) : null}
            {b.sales.averageCents !== null ? (
              <Fig icon={Sigma} label="Valor médio" value={formatMoney(b.sales.averageCents)} />
            ) : null}
            {b.payments ? (
              <Fig
                icon={HandCoins}
                label="Por receber"
                value={formatMoney(b.payments.toCollectCents)}
                note={`recebido ${formatMoney(b.payments.receivedCents)}`}
              />
            ) : null}
          </dl>

          {b.topItems.length > 0 ? (
            <p className="text-sm text-foreground">
              Mais vendidos: {b.topItems.map((item) => `${item.label} (${item.units})`).join(" · ")}
            </p>
          ) : null}

          {b.profit ? (
            <div className="space-y-2 rounded-xl border border-border bg-background p-3 text-sm">
              {b.profit.provisional ? (
                <p className="text-foreground" role="note">
                  Resultado provisório: há encomendas abertas, custos estimados ou por apurar.
                </p>
              ) : null}
              <dl className="grid gap-3 sm:grid-cols-4">
                <Fig
                  icon={PackageMinus}
                  label="Custo vendido"
                  value={formatMoney(b.profit.costCents)}
                />
                <Fig icon={TrendingUp} label="Margem" value={formatMoney(b.profit.marginCents)} />
                <Fig
                  icon={Receipt}
                  label="Despesas da feira"
                  value={
                    b.profit.fairExpensesCents === null
                      ? "—"
                      : formatMoney(b.profit.fairExpensesCents)
                  }
                  note={
                    b.profit.deliveryExpensesCents
                      ? `+ ${formatMoney(b.profit.deliveryExpensesCents)} de venda/entrega`
                      : undefined
                  }
                />
                <Fig
                  icon={Scale}
                  label={
                    b.profit.costState === CostState.Pending
                      ? "Resultado por apurar"
                      : b.profit.provisional
                        ? "Resultado estimado"
                        : "Resultado de gestão"
                  }
                  value={
                    b.profit.resultCents === null ? "Por apurar" : formatMoney(b.profit.resultCents)
                  }
                />
              </dl>
            </div>
          ) : null}

          {fair.status === FairStatus.Held ? (
            <div className="flex flex-wrap items-center gap-2">
              {fair.balanceClosedAt ? (
                <Badge variant="outline" className="gap-1.5 border-cacto/40 bg-cacto/10 text-cacto">
                  <CircleCheck className="size-3" aria-hidden="true" />
                  Balanço concluído a {formatDate(fair.balanceClosedAt)}
                </Badge>
              ) : (
                <>
                  <BalancePendingBadge />
                  {can(auth, Action.Fairs.Update) ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || pendingStock}
                      onClick={() =>
                        void run(
                          () => closeFairBalance({ data: { id: fair.id } }),
                          "Balanço concluído.",
                        )
                      }
                    >
                      <CheckCheck aria-hidden="true" />
                      Concluir balanço
                    </Button>
                  ) : null}
                  {pendingStock ? (
                    <span className="text-xs text-muted-foreground">
                      Ainda há estoque na banca.
                    </span>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
        </>
      )}
    </Section>
  );
}

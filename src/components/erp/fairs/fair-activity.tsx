import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, ShoppingBag } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { OrderStatusBadge } from "@/components/erp/orders/order-status-badge";
import { SaleStatusBadge } from "@/components/erp/sales/sale-status-badge";
import type { SaleStatus } from "@/lib/erp/sales/types";
import { Button } from "@/components/shared/ui/button";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getFairActivity } from "@/lib/erp/fairs/fairs.functions";
import { type FairDetail, FairStatus } from "@/lib/erp/fairs/types";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { orderStatusLabels, type OrderStatus } from "@/lib/erp/orders/types";
import { Section } from "./fair-panels-shared";

/** Sales and orders of the edition, and the shortcuts that open them with the edition filled in. */
export function FairActivity({ fair }: { fair: FairDetail }) {
  const auth = useAuth();
  const activity = useQuery({
    queryKey: ["fair-activity", fair.id],
    queryFn: () => getFairActivity({ data: { id: fair.id } }),
  });
  const data = activity.data?.ok ? activity.data : null;

  return (
    <Section
      title="Vendas e encomendas"
      icon={ShoppingBag}
      action={
        <div className="flex flex-wrap gap-2">
          {can(auth, "sales.create") && fair.status === FairStatus.Confirmed ? (
            <Button asChild size="sm">
              <Link to="/admin/sales/new" search={{ fair: fair.id }}>
                <Plus aria-hidden="true" />
                Nova venda
              </Link>
            </Button>
          ) : null}
          {can(auth, "orders.create") && ["confirmed", "held"].includes(fair.status) ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/orders/new" search={{ fair: fair.id }}>
                <Plus aria-hidden="true" />
                Nova encomenda
              </Link>
            </Button>
          ) : null}
        </div>
      }
    >
      {!data ? (
        activity.data && !activity.data.ok ? (
          <p className="text-sm text-destructive">{activity.data.message}</p>
        ) : (
          <ListSkeleton rows={2} height="h-10" />
        )
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">Vendas ({data.sales.length})</h3>
            {data.sales.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="Ainda sem vendas"
                description="As vendas feitas nesta edição aparecem aqui."
              />
            ) : null}
            <ul className="space-y-1 text-sm">
              {data.sales.map((sale) => (
                <li key={sale.id}>
                  <Link
                    to="/admin/sales/$saleId"
                    params={{ saleId: sale.id }}
                    className="flex justify-between gap-2 rounded-lg border border-border px-3 py-1.5 hover:bg-accent"
                  >
                    <span>
                      {sale.number} · {formatDate(sale.saleDate)}
                      {sale.fromOrder ? " · de encomenda" : ""}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-muted-foreground">{formatMoney(sale.totalCents)}</span>
                      <SaleStatusBadge status={sale.status as SaleStatus} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">
              Encomendas captadas ({data.orders.length})
            </h3>
            {data.orders.length === 0 ? (
              <EmptyState
                icon={ShoppingBag}
                title="Ainda sem encomendas"
                description="As encomendas captadas nesta edição aparecem aqui."
              />
            ) : null}
            <ul className="space-y-1 text-sm">
              {data.orders.map((order) => (
                <li key={order.id}>
                  <Link
                    to="/admin/orders/$orderId"
                    params={{ orderId: order.id }}
                    className="flex justify-between gap-2 rounded-lg border border-border px-3 py-1.5 hover:bg-accent"
                  >
                    <span>
                      {order.number} · {order.customerName ?? "Sem cliente"}
                    </span>
                    {order.status in orderStatusLabels ? (
                      <OrderStatusBadge status={order.status as OrderStatus} />
                    ) : (
                      <span className="text-muted-foreground">{order.status}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Section>
  );
}

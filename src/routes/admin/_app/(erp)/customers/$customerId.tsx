import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ClipboardList, Lock, Plus, ShoppingBag, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { ListSkeleton, PageSkeleton } from "@/components/shared/admin/skeletons";
import { OrderStatusBadge } from "@/components/erp/orders/order-status-badge";
import { SaleStatusBadge } from "@/components/erp/sales/sale-status-badge";
import { CustomerStatusBadge } from "@/components/erp/customers/customer-status-badge";
import { CustomerForm } from "@/components/erp/customers/customer-form";
import { CustomerStatusActions } from "@/components/erp/customers/customer-status-actions";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  getCustomer,
  getCustomerOrders,
  listCustomerSources,
} from "@/lib/erp/customers/customers.functions";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { orderStatusLabels, type OrderStatus } from "@/lib/erp/orders/types";
import { listCustomerSales } from "@/lib/erp/sales/sales.functions";
import { SectionCard } from "@/components/shared/admin/section-card";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/customers/$customerId")({
  head: adminHead("Cliente"),
  beforeLoad: ({ context }) => requireAction(context, Action.Customers.View),
  loader: async ({ params }) => ({
    customer: await getCustomer({ data: { id: params.customerId } }),
    sources: await listCustomerSources(),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: CustomerPage,
});

function CustomerPage() {
  const { customer: result, sources } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Cliente indisponível"
        message={result.message}
        backTo="/admin/customers"
        backLabel="Voltar aos clientes"
      />
    );
  }

  const { customer } = result;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <PageHeader
        title={customer.name}
        breadcrumbs={[
          { label: "Operação" },
          { label: "Clientes", to: "/admin/customers" },
          { label: customer.name },
        ]}
        actions={
          <>
            <CustomerStatusBadge status={customer.status} />
            <CustomerStatusActions customer={customer} />
          </>
        }
      />

      <CustomerForm
        key={customer.id}
        customer={customer}
        sources={sources.ok ? sources.sources : []}
        readOnly={!can(auth, Action.Customers.Update)}
      />

      <History customerId={customer.id} />
    </div>
  );
}

const PAGE_SIZE = 5;

function Section({
  id,
  title,
  icon: Icon,
  children,
}: {
  id: string;
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <SectionCard className="space-y-3" aria-labelledby={id}>
      <h2 id={id} className="flex items-center gap-2 heading-card text-foreground">
        <Icon className="size-5 text-argila" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </SectionCard>
  );
}

const rowClass =
  "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm transition-colors hover:bg-accent";

function History({ customerId }: { customerId: string }) {
  return (
    <>
      <Orders customerId={customerId} />
      <Purchases customerId={customerId} />
    </>
  );
}

function Orders({ customerId }: { customerId: string }) {
  const auth = useAuth();
  const allowed = can(auth, Action.Orders.View);
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [QueryKey.CustomerOrders, customerId, page],
    queryFn: () => getCustomerOrders({ data: { customerId, page, pageSize: PAGE_SIZE } }),
    enabled: allowed,
    placeholderData: keepPreviousData,
  });

  return (
    <Section id="customer-orders" title="Encomendas" icon={ClipboardList}>
      {!allowed ? (
        <EmptyState
          icon={Lock}
          title="Sem acesso às encomendas"
          description="O seu perfil não inclui a consulta de encomendas."
        />
      ) : isLoading ? (
        <ListSkeleton rows={2} height="h-10" />
      ) : !data || !data.ok ? (
        <p className="text-sm text-destructive">
          {data?.ok === false ? data.message : "Não foi possível carregar as encomendas."}
        </p>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nenhuma encomenda ainda"
          description="Quando este cliente fizer uma encomenda, ela aparece aqui com o estado e o valor."
          action={
            can(auth, Action.Orders.Create) ? (
              <Button asChild>
                <Link to="/admin/orders/new">
                  <Plus aria-hidden="true" />
                  Nova encomenda
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className={isFetching ? "space-y-2 opacity-70" : "space-y-2"}>
            {data.rows.map((order) => (
              <li key={order.id}>
                <Link
                  to="/admin/orders/$orderId"
                  params={{ orderId: order.id }}
                  className={rowClass}
                >
                  <span>
                    <span className="font-medium text-foreground">{order.number}</span>
                    {order.dueDate ? (
                      <span className="ml-2 text-muted-foreground">
                        prazo {formatDate(order.dueDate)}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-foreground">{formatMoney(order.totalCents)}</span>
                    {order.status in orderStatusLabels ? (
                      <OrderStatusBadge status={order.status as OrderStatus} />
                    ) : (
                      <Badge variant="outline">{order.status}</Badge>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {data.total > PAGE_SIZE ? (
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={data.total}
              onPageChange={setPage}
              disabled={isFetching}
            />
          ) : null}
        </>
      )}
    </Section>
  );
}

function Purchases({ customerId }: { customerId: string }) {
  const auth = useAuth();
  const allowed = can(auth, Action.Sales.View);
  const { data, isLoading } = useQuery({
    queryKey: [QueryKey.CustomerSales, customerId],
    queryFn: () => listCustomerSales({ data: { customerId } }),
    enabled: allowed,
  });

  return (
    <Section id="customer-purchases" title="Compras" icon={ShoppingBag}>
      {!allowed ? (
        <EmptyState
          icon={Lock}
          title="Sem acesso às compras"
          description="Sem permissão para ver as vendas deste cliente."
        />
      ) : isLoading ? (
        <ListSkeleton rows={2} height="h-10" />
      ) : data && !data.ok ? (
        <p className="text-sm text-destructive">{data.message}</p>
      ) : data?.ok && data.sales.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Nenhuma compra registrada"
          description="As vendas confirmadas deste cliente aparecem aqui, já com as devoluções descontadas."
          action={
            can(auth, Action.Sales.Create) ? (
              <Button asChild>
                <Link to="/admin/sales/new">
                  <Plus aria-hidden="true" />
                  Nova venda
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : data?.ok ? (
        <>
          <p className="text-sm text-foreground">
            Total líquido (sem vendas anuladas, descontadas devoluções):{" "}
            <strong>
              {data.netByCurrency.length === 0
                ? formatMoney(0)
                : data.netByCurrency
                    .map((item) => formatMoney(item.netCents, item.currency))
                    .join(" · ")}
            </strong>
          </p>
          <ul className="space-y-2">
            {data.sales.map((sale) => (
              <li key={sale.id}>
                <Link to="/admin/sales/$saleId" params={{ saleId: sale.id }} className={rowClass}>
                  <span className="text-foreground">
                    {sale.number} · {formatDate(sale.saleDate)}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground">
                      {formatMoney(sale.totalCents - sale.returnedCents, sale.currency)}
                    </span>
                    <SaleStatusBadge status={sale.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Section>
  );
}

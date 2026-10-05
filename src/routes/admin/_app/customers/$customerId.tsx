import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { PageSkeleton } from "@/components/admin/skeletons";
import { CustomerForm } from "@/components/customers/customer-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  deleteCustomer,
  getCustomer,
  getCustomerOrders,
  listCustomerSources,
  setCustomerStatus,
} from "@/lib/customers/customers.functions";
import { customerStatusLabels, type Customer } from "@/lib/customers/types";
import { formatDate, formatMoney } from "@/lib/format";
import { listCustomerSales } from "@/lib/sales/sales.functions";
import { orderStatusLabels, type OrderStatus } from "@/lib/orders/types";

export const Route = createFileRoute("/admin/_app/customers/$customerId")({
  head: adminHead("Cliente"),
  beforeLoad: ({ context }) => requireAction(context, "customers.view"),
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
      <EmptyState
        title="Cliente indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/customers">Voltar aos clientes</Link>
          </Button>
        }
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
        actions={<Badge variant="outline">{customerStatusLabels[customer.status]}</Badge>}
      />

      <CustomerForm
        key={customer.id}
        customer={customer}
        sources={sources.ok ? sources.sources : []}
        readOnly={!can(auth, "customers.update")}
      />

      <History customerId={customer.id} />
      <StatusPanel customer={customer} />
    </div>
  );
}

const PAGE_SIZE = 5;

/** Orders come from the orders module; purchases from Sales (confirmed, net of returns). */
function History({ customerId }: { customerId: string }) {
  const auth = useAuth();
  const allowed = can(auth, "orders.view");
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["customer-orders", customerId, page],
    queryFn: () => getCustomerOrders({ data: { customerId, page, pageSize: PAGE_SIZE } }),
    enabled: allowed,
    placeholderData: keepPreviousData,
  });

  return (
    <section aria-labelledby="customer-history" className="space-y-4">
      <h2 id="customer-history" className="font-display text-xl text-foreground">
        Histórico
      </h2>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-foreground">Encomendas</h3>
        {!allowed ? (
          <p className="text-sm text-muted-foreground">
            O seu perfil não inclui a consulta de encomendas.
          </p>
        ) : isLoading ? (
          <p className="text-sm text-muted-foreground">A carregar…</p>
        ) : !data || !data.ok ? (
          <p className="text-sm text-destructive">
            {data?.ok === false ? data.message : "Não foi possível carregar as encomendas."}
          </p>
        ) : data.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há encomendas.</p>
        ) : (
          <>
            <ul className={isFetching ? "space-y-2 opacity-70" : "space-y-2"}>
              {data.rows.map((order) => (
                <li key={order.id}>
                  <Link
                    to="/admin/orders/$orderId"
                    params={{ orderId: order.id }}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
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
                      <Badge variant="outline">
                        {orderStatusLabels[order.status as OrderStatus] ?? order.status}
                      </Badge>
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
      </div>

      <Purchases customerId={customerId} />
    </section>
  );
}

function StatusPanel({ customer }: { customer: Customer }) {
  const auth = useAuth();
  const router = useRouter();
  const canArchive = can(auth, "customers.delete");
  const canReactivate = can(auth, "customers.update");
  const archived = customer.status === "archived";
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"status" | "delete" | null>(null);

  if (!(archived ? canReactivate : canArchive) && !canArchive) return null;

  async function changeStatus() {
    setBusy(true);
    const res = await setCustomerStatus({
      data: { id: customer.id, status: archived ? "active" : "archived" },
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(archived ? "Cliente reativado." : "Cliente arquivado.");
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteCustomer({ data: { id: customer.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Cliente «${customer.name}» eliminado.`);
    await router.navigate({ to: "/admin/customers" });
    return true;
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Estado da ficha</h2>
      <p className="text-sm text-muted-foreground">
        {archived
          ? "Arquivado: não aparece ao escolher um cliente, mas o histórico mantém-se."
          : "Arquivar tira a ficha dos seletores sem apagar o histórico; encomendas em curso continuam acessíveis. Não apaga nem anonimiza dados pessoais."}
      </p>
      <div className="flex flex-wrap gap-2">
        {(archived ? canReactivate : canArchive) ? (
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("status")}>
            {archived ? "Reativar ficha" : "Arquivar ficha"}
          </Button>
        ) : null}
        {canArchive ? (
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("delete")}>
            Eliminar ficha
          </Button>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirm === "status"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive={!archived}
        busy={busy}
        title={archived ? "Reativar ficha?" : "Arquivar ficha?"}
        description={
          <p>
            {archived
              ? `«${customer.name}» volta a aparecer ao escolher um cliente.`
              : `«${customer.name}» deixa de aparecer ao escolher um cliente. O histórico mantém-se.`}
          </p>
        }
        confirmLabel={archived ? "Reativar" : "Arquivar"}
        onConfirm={changeStatus}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Eliminar ficha?"
        description={
          <p>
            A ficha de «{customer.name}» será eliminada de forma definitiva. Só é possível se não
            tiver encomendas ou outras referências; caso contrário, arquive-a.
          </p>
        }
        confirmLabel="Eliminar ficha"
        onConfirm={remove}
      />
    </section>
  );
}

function Purchases({ customerId }: { customerId: string }) {
  const auth = useAuth();
  const allowed = can(auth, "sales.view");
  const { data, isLoading } = useQuery({
    queryKey: ["customer-sales", customerId],
    queryFn: () => listCustomerSales({ data: { customerId } }),
    enabled: allowed,
  });

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-foreground">Compras</h3>
      {!allowed ? (
        <p className="text-sm text-muted-foreground">
          Sem permissão para ver as vendas deste cliente.
        </p>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">A carregar…</p>
      ) : data && !data.ok ? (
        <p className="text-sm text-destructive">{data.message}</p>
      ) : data?.ok && data.sales.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há compras registadas.</p>
      ) : data?.ok ? (
        <>
          <p className="text-sm text-foreground">
            Total líquido (sem vendas anuladas, descontadas devoluções):{" "}
            <strong>{formatMoney(data.netCents)}</strong>
          </p>
          <ul className="space-y-1 text-sm">
            {data.sales.map((sale) => (
              <li key={sale.id}>
                <Link
                  to="/admin/sales/$saleId"
                  params={{ saleId: sale.id }}
                  className="flex flex-wrap justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 hover:bg-accent"
                >
                  <span className="text-foreground">
                    {sale.number} · {formatDate(sale.saleDate)}
                    {sale.status === "voided" ? " · anulada" : ""}
                  </span>
                  <span className="text-muted-foreground">
                    {formatMoney(sale.totalCents - sale.returnedCents)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

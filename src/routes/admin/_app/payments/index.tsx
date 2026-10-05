import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Wallet } from "lucide-react";
import { useState } from "react";

import { ListContent, ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { RefundDialog, RegisterPaymentDialog } from "@/components/payments/payment-dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { listPayments, listReceivables } from "@/lib/payments/payments.functions";
import {
  paymentKindLabels,
  paymentMethodLabels,
  receivableStatusLabels,
  type Receivable,
} from "@/lib/payments/types";

export const Route = createFileRoute("/admin/_app/payments/")({
  head: adminHead("Pagamentos"),
  beforeLoad: ({ context }) => requireAction(context, "payments.view"),
  component: PaymentsPage,
});

const PAGE_SIZE = 10;
type Tab = "to_collect" | "to_refund" | "movements";

function PaymentsPage() {
  const list = useListState<Tab>("to_collect");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pagamentos"
        description="O que está acordado, recebido, por receber e por devolver — numa só conta por encomenda ou venda."
        breadcrumbs={[{ label: "Finanças" }, { label: "Pagamentos" }]}
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "to_collect", label: "A receber" },
          { value: "to_refund", label: "A devolver" },
          { value: "movements", label: "Recebimentos" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por cliente, encomenda, venda ou referência"
      />

      {list.status === "movements" ? (
        <Movements list={list} />
      ) : (
        <Accounts view={list.status} list={list} />
      )}
    </div>
  );
}

type ListState = ReturnType<typeof useListState<Tab>>;

function Accounts({ view, list }: { view: "to_collect" | "to_refund"; list: ListState }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState<Receivable | null>(null);
  const [refunding, setRefunding] = useState<Receivable | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["receivables", view, list.debouncedSearch, list.page],
    queryFn: () =>
      listReceivables({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          view,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Wallet}
        emptyTitle={view === "to_collect" ? "Nada por receber" : "Nada por devolver"}
        emptyDescription="Quando houver valores em aberto, aparecem aqui."
        renderRow={(item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
          >
            <span className="min-w-0">
              <span className="block font-medium text-foreground">
                {item.customerName ?? "Sem cliente"} · {item.orderNumber ?? item.saleNumber}
              </span>
              <span className="block text-sm text-muted-foreground">
                Devido {formatMoney(item.dueCents)} · recebido {formatMoney(item.receivedCents)}
                {item.nextDueDate ? ` · vence ${formatDate(item.nextDueDate)}` : ""}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-2 text-sm">
              {item.overdue ? <Badge variant="destructive">Em atraso</Badge> : null}
              <Badge variant="outline">{receivableStatusLabels[item.status]}</Badge>
              <span className="text-foreground">
                {view === "to_collect"
                  ? formatMoney(item.toCollectCents)
                  : formatMoney(item.toRefundCents)}
              </span>
              {view === "to_collect" && can(auth, "payments.register") ? (
                <Button size="sm" onClick={() => setPaying(item)}>
                  Registar pagamento
                </Button>
              ) : null}
              {view === "to_refund" && can(auth, "payments.refund") ? (
                <Button size="sm" variant="outline" onClick={() => setRefunding(item)}>
                  Registar reembolso
                </Button>
              ) : null}
              {item.orderId ? (
                <Button asChild size="sm" variant="ghost">
                  <Link to="/admin/orders/$orderId" params={{ orderId: item.orderId }}>
                    Abrir
                  </Link>
                </Button>
              ) : item.saleId ? (
                <Button asChild size="sm" variant="ghost">
                  <Link to="/admin/sales/$saleId" params={{ saleId: item.saleId }}>
                    Abrir
                  </Link>
                </Button>
              ) : null}
            </span>
          </li>
        )}
      />

      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={list.page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={list.setPage}
          disabled={isFetching}
        />
      ) : null}

      {paying ? (
        <RegisterPaymentDialog
          open
          onOpenChange={(open) => !open && setPaying(null)}
          receivableId={paying.id}
          toCollectCents={paying.toCollectCents}
          title={`${paying.customerName ?? "Sem cliente"} · ${paying.orderNumber ?? paying.saleNumber ?? ""}`}
          onDone={() => queryClient.invalidateQueries({ queryKey: ["receivables"] })}
        />
      ) : null}
      {refunding ? (
        <RefundDialog
          open
          onOpenChange={(open) => !open && setRefunding(null)}
          receivableId={refunding.id}
          toRefundCents={refunding.toRefundCents}
          onDone={() => queryClient.invalidateQueries({ queryKey: ["receivables"] })}
        />
      ) : null}
    </>
  );
}

function Movements({ list }: { list: ListState }) {
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["payments", list.debouncedSearch, list.page],
    queryFn: () =>
      listPayments({
        data: { page: list.page, pageSize: PAGE_SIZE, search: list.debouncedSearch || undefined },
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <ListContent
        isLoading={isLoading}
        isStale={isFetching}
        failure={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        rows={data?.ok ? data.rows : []}
        search={list.debouncedSearch}
        onClearSearch={() => list.setSearch("")}
        emptyIcon={Wallet}
        emptyTitle="Ainda não há movimentos"
        emptyDescription="Os recebimentos e reembolsos registados aparecem aqui, pela data em que o dinheiro entrou ou saiu."
        renderRow={(item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
          >
            <span className="min-w-0">
              <span
                className={
                  item.reversed
                    ? "block font-medium text-muted-foreground line-through"
                    : "block font-medium text-foreground"
                }
              >
                {paymentKindLabels[item.kind]} · {paymentMethodLabels[item.method]}
              </span>
              <span className="block text-sm text-muted-foreground">
                {item.who} · {item.origin} · {formatDate(item.effectiveDate)}
                {item.reference ? ` · ${item.reference}` : ""}
              </span>
            </span>
            <span className="flex items-center gap-2 text-sm">
              {item.reversed ? <Badge variant="outline">Estornado</Badge> : null}
              <span className="text-foreground">
                {item.effectCents < 0 ? "−" : ""}
                {formatMoney(item.amountCents)}
              </span>
            </span>
          </li>
        )}
      />
      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={list.page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={list.setPage}
          disabled={isFetching}
        />
      ) : null}
    </>
  );
}

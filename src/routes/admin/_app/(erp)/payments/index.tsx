import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ExternalLink, HandCoins, Undo2, Wallet } from "lucide-react";
import { useState } from "react";
import { DataTable, type DataTableAction } from "@/components/shared/admin/data-table";
import { FocusChip } from "@/components/shared/admin/focus-chip";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  PAYMENT_PAGE_SIZE,
  movementColumns,
  paymentTabs,
  receivableColumns,
  type PaymentTab,
} from "@/components/erp/payments/payment-columns";
import { GatewayEventsPanel } from "@/components/erp/payments/gateway-events";
import { PaymentExceptionsList } from "@/components/erp/payments/payment-exceptions";
import { RefundDialog, RegisterPaymentDialog } from "@/components/erp/payments/payment-dialogs";
import { useListState } from "@/hooks/shared/use-list-state";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { listTableProps } from "@/lib/shared/list-table";
import { listPayments, listReceivables } from "@/lib/erp/payments/payments.functions";
import type { Receivable } from "@/lib/erp/payments/types";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/payments/")({
  head: adminHead("Pagamentos"),
  beforeLoad: ({ context }) => requireAction(context, Action.Payments.View),
  validateSearch: (
    search: Record<string, unknown>,
  ): { overdue?: true | undefined; tab?: "to_refund" | undefined } => ({
    overdue: search["overdue"] === true || search["overdue"] === "true" ? true : undefined,
    tab: search["tab"] === "to_refund" ? "to_refund" : undefined,
  }),
  component: PaymentsPage,
});

function PaymentsPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { overdue, tab } = Route.useSearch();
  const auth = useAuth();
  const list = useListState<PaymentTab>(tab ?? "to_collect");
  const canGateway = can(auth, Action.Payments.Gateway);
  const status = list.status === "events" && !canGateway ? "to_collect" : list.status;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pagamentos"
        description="O que está acordado, recebido, por receber e por devolver — numa só conta por encomenda ou venda."
        breadcrumbs={[{ label: "Finanças" }, { label: "Pagamentos" }]}
      />

      {overdue && status === "to_collect" ? (
        <FocusChip
          label="Contas com prestações vencidas"
          onClear={() => void navigate({ search: {}, replace: true })}
        />
      ) : null}

      <ListToolbar<PaymentTab>
        tabs={paymentTabs.filter((item) => item.value !== "events" || canGateway)}
        status={status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por cliente, encomenda, venda ou referência"
      />

      <PaymentsBody list={list} status={status} overdueOnly={Boolean(overdue)} />
    </div>
  );
}

type ListState = ReturnType<typeof useListState<PaymentTab>>;

function PaymentsBody({
  list,
  status,
  overdueOnly,
}: {
  list: ListState;
  status: PaymentTab;
  overdueOnly: boolean;
}) {
  if (status === "movements") return <Movements list={list} />;
  if (status === "exceptions") return <PaymentExceptionsList />;
  if (status === "events") return <GatewayEventsPanel />;
  return <Accounts view={status} list={list} overdueOnly={overdueOnly} />;
}

function Accounts({
  view,
  list,
  overdueOnly,
}: {
  view: "to_collect" | "to_refund";
  list: ListState;
  overdueOnly: boolean;
}) {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState<Receivable | null>(null);
  const [refunding, setRefunding] = useState<Receivable | null>(null);

  const query = useQuery({
    queryKey: [QueryKey.Receivables, view, overdueOnly, list.debouncedSearch, list.page],
    queryFn: () =>
      listReceivables({
        data: {
          page: list.page,
          pageSize: PAYMENT_PAGE_SIZE,
          view,
          search: list.debouncedSearch || undefined,
          ...(overdueOnly && view === "to_collect" ? { overdueOnly: true } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: PAYMENT_PAGE_SIZE });

  const actions = (item: Receivable): DataTableAction<Receivable>[] => [
    ...(view === "to_collect" && can(auth, Action.Payments.Register)
      ? [
          {
            id: "pay",
            label: "Registrar pagamento",
            icon: HandCoins,
            onSelect: setPaying,
            disabled: item.toCollectCents <= 0,
          },
        ]
      : []),
    ...(view === "to_refund" && can(auth, Action.Payments.Refund)
      ? [{ id: "refund", label: "Registrar reembolso", icon: Undo2, onSelect: setRefunding }]
      : []),
    ...(item.orderId || item.saleId
      ? [
          {
            id: "open",
            label: item.orderId ? "Abrir encomenda" : "Abrir venda",
            icon: ExternalLink,
            onSelect: (row: Receivable) =>
              void (row.orderId
                ? router.navigate({
                    to: "/admin/orders/$orderId",
                    params: { orderId: row.orderId },
                  })
                : row.saleId
                  ? router.navigate({ to: "/admin/sales/$saleId", params: { saleId: row.saleId } })
                  : undefined),
          },
        ]
      : []),
  ];

  return (
    <>
      <DataTable
        {...table}
        caption={view === "to_collect" ? "Contas a receber" : "Contas a devolver"}
        columns={receivableColumns(view)}
        rowKey={(item) => item.id}
        rowLabel={(item) =>
          `${item.customerName ?? "Sem cliente"} ${item.orderNumber ?? item.saleNumber ?? ""}`
        }
        actions={actions}
        empty={
          <SearchableEmptyState
            icon={Wallet}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle={view === "to_collect" ? "Nada por receber" : "Nada por devolver"}
            emptyDescription="Quando houver valores em aberto, aparecem aqui."
            noResultsDescription="Tente outro cliente, encomenda ou venda."
          />
        }
      />

      {paying ? (
        <RegisterPaymentDialog
          open
          onOpenChange={(open) => !open && setPaying(null)}
          receivableId={paying.id}
          toCollectCents={paying.toCollectCents}
          currency={paying.currency}
          title={`${paying.customerName ?? "Sem cliente"} · ${paying.orderNumber ?? paying.saleNumber ?? ""}`}
          onDone={() => queryClient.invalidateQueries({ queryKey: [QueryKey.Receivables] })}
        />
      ) : null}
      {refunding ? (
        <RefundDialog
          open
          onOpenChange={(open) => !open && setRefunding(null)}
          receivableId={refunding.id}
          toRefundCents={refunding.toRefundCents}
          currency={refunding.currency}
          onDone={() => queryClient.invalidateQueries({ queryKey: [QueryKey.Receivables] })}
        />
      ) : null}
    </>
  );
}

function Movements({ list }: { list: ListState }) {
  const query = useQuery({
    queryKey: [QueryKey.Payments, list.debouncedSearch, list.page],
    queryFn: () =>
      listPayments({
        data: {
          page: list.page,
          pageSize: PAYMENT_PAGE_SIZE,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: PAYMENT_PAGE_SIZE });

  return (
    <DataTable
      {...table}
      caption="Recebimentos e reembolsos"
      columns={movementColumns}
      rowKey={(item) => item.id}
      rowLabel={(item) => `${item.who} ${item.origin}`}
      empty={
        <SearchableEmptyState
          icon={Wallet}
          search={list.debouncedSearch}
          onClearSearch={() => list.setSearch("")}
          emptyTitle="Ainda não há movimentos"
          emptyDescription="Os recebimentos e reembolsos registrados aparecem aqui, pela data em que o dinheiro entrou ou saiu."
          noResultsDescription="Tente outro cliente, encomenda, venda ou referência."
        />
      }
    />
  );
}

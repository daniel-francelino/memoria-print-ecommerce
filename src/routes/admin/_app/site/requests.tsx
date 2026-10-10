import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Inbox, Mail, MessageCircle, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { EmptyState } from "@/components/admin/empty-state";
import { SelectField, TextAreaField } from "@/components/admin/form-fields";
import { PageHeader } from "@/components/admin/page-header";
import { PaginationBar } from "@/components/admin/pagination-bar";
import { ListSkeleton } from "@/components/admin/skeletons";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useFormSubmit } from "@/hooks/use-form-submit";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime } from "@/lib/format";
import { LANGUAGE_LABELS } from "@/lib/language";
import {
  convertCustomRequest,
  listCustomRequests,
  updateCustomRequest,
} from "@/lib/site/requests.functions";
import { updateRequestSchema } from "@/lib/site/schemas";
import {
  REQUEST_STATUSES,
  requestStatusLabels,
  type RequestStatus,
  type SiteCustomRequest,
} from "@/lib/site/types";
import { cn } from "@/lib/utils";

type Search = { status?: RequestStatus | undefined; request?: string | undefined };

export const Route = createFileRoute("/admin/_app/site/requests")({
  head: adminHead("Pedidos de personalizado"),
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(typeof search["status"] === "string" &&
    (REQUEST_STATUSES as readonly string[]).includes(search["status"])
      ? { status: search["status"] as RequestStatus }
      : {}),
    ...(typeof search["request"] === "string" ? { request: search["request"] } : {}),
  }),
  beforeLoad: ({ context }) => requireAction(context, "site.requests"),
  component: RequestsPage,
});

const PAGE_SIZE = 20;

const statusStyle: Record<RequestStatus, string> = {
  new: "bg-terracota text-areia",
  contacted: "bg-amarelo text-tinta",
  converted: "bg-cacto text-areia",
  discarded: "bg-areia-escura text-foreground",
};

function StatusBadge({ status }: { status: RequestStatus }) {
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", statusStyle[status])}>
      {requestStatusLabels[status]}
    </span>
  );
}

/** wa.me wants only digits, with the country code. */
const whatsappOf = (phone: string) => `https://wa.me/${phone.replace(/[^0-9]/g, "")}`;

function RequestsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [page, setPage] = useState(1);
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["site-requests", search.status ?? "all", page],
    queryFn: () =>
      listCustomRequests({
        data: { ...(search.status ? { status: search.status } : {}), page, pageSize: PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
  const rows = data?.ok ? data.rows : [];
  const open = rows.find((item) => item.id === search.request) ?? null;

  const setStatus = (status: RequestStatus | undefined) => {
    setPage(1);
    void navigate({ search: { ...(status ? { status } : {}) }, replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pedidos de personalizado"
        description="O que as pessoas pedem pelo formulário do site: responder, acompanhar e passar a cliente do ERP."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Pedidos de personalizado" }]}
      />

      <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        O formulário ainda não está no site: entra na etapa de integração. A recepção já está
        pronta, com proteção contra envios automáticos e limite de pedidos por contato.
      </p>

      <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
        {[undefined, ...REQUEST_STATUSES].map((status) => {
          const active = search.status === status;
          return (
            <Button
              key={status ?? "all"}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              className="min-h-10 rounded-full"
              aria-pressed={active}
              onClick={() => setStatus(status)}
            >
              {status ? requestStatusLabels[status] : "Todos"}
            </Button>
          );
        })}
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} height="h-24" />
      ) : !data?.ok ? (
        <EmptyState
          title="Não foi possível carregar os pedidos"
          description={data?.message ?? "Tente de novo."}
          action={<Button onClick={() => void refetch()}>Tentar de novo</Button>}
        />
      ) : data.total === 0 ? (
        <EmptyState
          icon={Inbox}
          title={search.status ? "Nenhum pedido neste estado" : "Ainda não chegou nenhum pedido"}
          description="Os pedidos enviados pelo formulário do site aparecem aqui e avisam a equipe."
        />
      ) : (
        <>
          <ul className="space-y-3" aria-busy={isFetching}>
            {rows.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() =>
                    void navigate({ search: { ...search, request: item.id }, replace: true })
                  }
                  className="flex w-full flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">
                      Nº {item.number} · {item.name}
                    </span>
                    <StatusBadge status={item.status} />
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </span>
                  </span>
                  <span className="line-clamp-2 text-sm text-muted-foreground">{item.message}</span>
                </button>
              </li>
            ))}
          </ul>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={data.total}
            onPageChange={setPage}
            disabled={isFetching}
          />
        </>
      )}

      <Sheet
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) void navigate({ search: { ...search, request: undefined }, replace: true });
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {open ? (
            <RequestDetail
              key={`${open.id}-${open.version}`}
              request={open}
              onChanged={async () => {
                await refetch();
              }}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function RequestDetail({
  request,
  onChanged,
}: {
  request: SiteCustomRequest;
  onChanged: () => Promise<void>;
}) {
  const { auth } = Route.useRouteContext();
  const [status, setStatus] = useState<RequestStatus>(request.status);
  const [note, setNote] = useState(request.internalNote ?? "");
  const { formRef, errors, error, busy, submit } = useFormSubmit();
  const { busy: converting, run } = useServerAction();
  const canConvert = can(auth, "customers.create") && !request.customerId;

  async function save(event: FormEvent) {
    event.preventDefault();
    await submit(
      updateRequestSchema,
      { id: request.id, status, note, version: request.version },
      (data) => updateCustomRequest({ data }),
      async () => {
        toast.success("Pedido atualizado.");
        await onChanged();
      },
    );
  }

  return (
    <div className="space-y-6">
      <SheetHeader>
        <SheetTitle className="font-display text-xl">
          Pedido nº {request.number} · {request.name}
        </SheetTitle>
        <SheetDescription>
          {formatDateTime(request.createdAt)} · {LANGUAGE_LABELS[request.language]}
        </SheetDescription>
      </SheetHeader>

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-foreground">Mensagem</h3>
        <p className="whitespace-pre-line rounded-xl bg-areia-clara p-3 text-sm text-foreground">
          {request.message}
        </p>
        {request.printRef ? (
          <p className="text-sm text-muted-foreground">Print mencionado: {request.printRef}</p>
        ) : null}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-foreground">Contato</h3>
        <div className="flex flex-wrap gap-2">
          {request.email ? (
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${request.email}`}>
                <Mail aria-hidden />
                {request.email}
              </a>
            </Button>
          ) : null}
          {request.phone ? (
            <Button asChild variant="outline" size="sm">
              <a href={whatsappOf(request.phone)} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden />
                {request.phone}
              </a>
            </Button>
          ) : null}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-foreground">Cliente</h3>
        {request.customerId ? (
          <p className="text-sm">
            <Link
              to="/admin/customers/$customerId"
              params={{ customerId: request.customerId }}
              className="text-azul underline-offset-4 hover:underline"
            >
              {request.customerName ?? "Ver cliente"}
            </Link>
          </p>
        ) : canConvert ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Liga o pedido ao cliente com o mesmo email ou telefone, ou cria um novo (origem
              «Site»).
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={converting}
              onClick={() =>
                void run(() => convertCustomRequest({ data: { id: request.id } }), {
                  success: "Pedido ligado ao cliente.",
                  after: onChanged,
                })
              }
            >
              <UserPlus aria-hidden />
              {converting ? "Criando…" : "Criar ou ligar cliente"}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Ainda sem cliente no ERP.</p>
        )}
      </section>

      <form ref={formRef} noValidate onSubmit={(event) => void save(event)} className="space-y-4">
        <SelectField
          id="request-status"
          label="Estado"
          value={status}
          onValueChange={(value) => setStatus(value as RequestStatus)}
          options={REQUEST_STATUSES.map((value) => ({
            value,
            label: requestStatusLabels[value],
          }))}
          error={errors["status"]}
          disabled={busy}
        />
        <TextAreaField
          id="request-note"
          label="Nota interna (opcional)"
          value={note}
          onValueChange={setNote}
          maxLength={1000}
          rows={3}
          error={errors["note"]}
          disabled={busy}
        />
        {request.handledAt ? (
          <p className="text-xs text-muted-foreground">
            Tratado em {formatDateTime(request.handledAt)}
            {request.handledByName ? ` por ${request.handledByName}` : ""}.
          </p>
        ) : null}
        <FormError message={error} />
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {busy ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </form>
    </div>
  );
}

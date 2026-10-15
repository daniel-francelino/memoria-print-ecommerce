import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleOff,
  Eye,
  Inbox,
  List,
  Mail,
  MessageCircle,
  Save,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { SelectField, TextAreaField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/shared/ui/sheet";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import { SITE_INTEGRATION_PENDING } from "@/lib/cms/common/integration";
import { LANGUAGE_FLAGS, LANGUAGE_LABELS } from "@/lib/shared/language";
import { listTableProps } from "@/lib/shared/list-table";
import { formatPhone } from "@/lib/shared/phone";
import {
  convertCustomRequest,
  countCustomRequests,
  listCustomRequests,
  updateCustomRequest,
} from "@/lib/cms/requests/requests.functions";
import { updateRequestSchema } from "@/lib/shared/content/schemas";
import {
  REQUEST_STATUSES,
  requestStatusLabels,
  type RequestStatus,
  type SiteCustomRequest,
} from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

type Search = {
  status?: RequestStatus | undefined;
  request?: string | undefined;
  q?: string | undefined;
  page?: number | undefined;
};

export const Route = createFileRoute("/admin/_app/(cms)/site/requests")({
  head: adminHead("Pedidos de personalizado"),
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(typeof search["status"] === "string" &&
    (REQUEST_STATUSES as readonly string[]).includes(search["status"])
      ? { status: search["status"] as RequestStatus }
      : {}),
    ...(typeof search["request"] === "string" ? { request: search["request"] } : {}),
    ...(typeof search["q"] === "string" && search["q"].trim()
      ? { q: search["q"].trim().slice(0, 80) }
      : {}),
    ...(Number.isInteger(Number(search["page"])) && Number(search["page"]) > 1
      ? { page: Number(search["page"]) }
      : {}),
  }),
  beforeLoad: ({ context }) => requireAction(context, "site.requests"),
  component: RequestsPage,
});

const PAGE_SIZE = 20;

const statusStyle: Record<RequestStatus, { icon: LucideIcon; className: string }> = {
  new: { icon: Inbox, className: "border-terracota/40 bg-terracota/10 text-terracota-escura" },
  contacted: { icon: MessageCircle, className: "border-amarelo/50 bg-amarelo/15 text-tinta" },
  converted: { icon: CircleCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  discarded: { icon: CircleOff, className: "border-border bg-muted text-muted-foreground" },
};

function StatusBadge({ status }: { status: RequestStatus }) {
  const { icon: Icon, className } = statusStyle[status];
  return (
    <Badge variant="outline" className={cn("gap-1.5", className)}>
      <Icon className="size-3" aria-hidden="true" />
      {requestStatusLabels[status]}
    </Badge>
  );
}

type RequestTab = RequestStatus | "all";

const requestColumns = (
  open: (request: SiteCustomRequest) => void,
): DataTableColumn<SiteCustomRequest>[] => [
  {
    id: "request",
    label: "Pedido",
    cell: (item) => (
      <RecordCell subtitle={item.message} truncateSubtitle>
        <a
          href={`?request=${item.id}`}
          onClick={(event) => {
            event.preventDefault();
            open(item);
          }}
        >
          Nº {item.number} · {item.name}
        </a>
      </RecordCell>
    ),
  },
  {
    id: "contact",
    label: "Contato",
    cell: (item) =>
      [item.email, item.phone ? formatPhone(item.phone) : null].filter(Boolean).join(" · ") || "—",
  },
  {
    id: "language",
    label: "Idioma",
    cell: (item) => (
      <span className="flex items-center gap-2">
        <CountryFlag code={LANGUAGE_FLAGS[item.language]} />
        {LANGUAGE_LABELS[item.language]}
      </span>
    ),
  },
  { id: "createdAt", label: "Recebido em", cell: (item) => formatDateTime(item.createdAt) },
  { id: "status", label: "Estado", cell: (item) => <StatusBadge status={item.status} /> },
];

/**
 * wa.me wants only digits, with the country code. A number written with «+» or «00» keeps its own
 * code; a bare nine-digit number is taken as Portuguese (the brand's market).
 */
const whatsappDigits = (phone: string) => {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  return digits.length === 9 ? `351${digits}` : digits;
};

const greeting: Record<string, (name: string, number: number) => string> = {
  pt: (name, number) =>
    `Olá, ${name}! Recebemos o seu pedido de print personalizado (nº ${number}) e queremos conversar consigo.`,
  en: (name, number) =>
    `Hi ${name}! We received your custom print request (no. ${number}) and would love to talk.`,
  es: (name, number) =>
    `¡Hola, ${name}! Recibimos tu pedido de print personalizado (nº ${number}) y queremos hablar contigo.`,
};

const whatsappOf = (request: SiteCustomRequest) =>
  `https://wa.me/${whatsappDigits(request.phone ?? "")}?text=${encodeURIComponent(
    (greeting[request.language] ?? greeting["pt"]!)(request.name, request.number),
  )}`;

function RequestsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const page = search.page ?? 1;
  const [text, setText] = useState(search.q ?? "");
  const debounced = useDebouncedValue(text.trim(), 300);
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["site-requests", search.status ?? "all", search.q ?? "", page],
    queryFn: () =>
      listCustomRequests({
        data: {
          ...(search.status ? { status: search.status } : {}),
          ...(search.q ? { search: search.q } : {}),
          page,
          pageSize: PAGE_SIZE,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: ["site-requests-counts"],
    queryFn: () => countCustomRequests(),
  });
  const countOf = (status: RequestStatus | undefined) =>
    counts.data?.ok
      ? status
        ? (counts.data.counts[status] ?? 0)
        : Object.values(counts.data.counts).reduce((sum, value) => sum + (value ?? 0), 0)
      : null;

  // A new search always starts on page 1.
  useEffect(() => {
    if ((search.q ?? "") !== debounced) {
      void navigate({
        search: (current) => ({ ...current, q: debounced || undefined, page: undefined }),
        replace: true,
      });
    }
    // Only the debounced text drives the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  const rows = data?.ok ? data.rows : [];
  const open = rows.find((item) => item.id === search.request) ?? null;

  const setStatus = (status: RequestStatus | undefined) => {
    void navigate({
      search: (current) => ({ ...current, status, page: undefined, request: undefined }),
      replace: true,
    });
  };
  const refreshAll = async () => {
    await Promise.all([refetch(), counts.refetch()]);
  };

  const tabValues: RequestTab[] = ["all", ...REQUEST_STATUSES];
  const tabs = tabValues.map((value) => {
    const status = value === "all" ? undefined : value;
    const count = countOf(status);
    const label = status ? requestStatusLabels[status] : "Todos";
    return {
      value,
      label: count === null ? label : `${label} (${count})`,
      icon: status ? statusStyle[status].icon : List,
    };
  });
  const table = listTableProps({
    query: { data, isLoading, isFetching, refetch },
    list: {
      page,
      setPage: (next) =>
        void navigate({
          search: (current) => ({ ...current, page: next > 1 ? next : undefined }),
        }),
    },
    pageSize: PAGE_SIZE,
  });
  const openRequest = (item: SiteCustomRequest) =>
    void navigate({ search: { ...search, request: item.id }, replace: true });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pedidos de personalizado"
        description="O que as pessoas pedem pelo formulário do site: responder, acompanhar e passar a cliente do ERP."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Pedidos de personalizado" }]}
      />

      {SITE_INTEGRATION_PENDING ? (
        <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
          O formulário ainda não está no site: entra na etapa de integração. A recepção já está
          pronta, com proteção contra envios automáticos e limite de pedidos por contato.
        </p>
      ) : null}

      <ListToolbar<RequestTab>
        tabs={tabs}
        status={search.status ?? "all"}
        onStatusChange={(value) => setStatus(value === "all" ? undefined : value)}
        search={text}
        onSearchChange={setText}
        placeholder="Pesquisar por nome, email, telefone ou mensagem"
      />

      <DataTable
        {...table}
        caption="Pedidos de personalizado"
        columns={requestColumns(openRequest)}
        rowKey={(item) => item.id}
        rowLabel={(item) => `pedido nº ${item.number}`}
        actions={() => [{ id: "open", label: "Abrir pedido", icon: Eye, onSelect: openRequest }]}
        empty={
          <SearchableEmptyState
            icon={Inbox}
            search={search.q ?? ""}
            onClearSearch={() => {
              setText("");
              void navigate({ search: { status: search.status }, replace: true });
            }}
            emptyTitle={
              search.status ? "Nenhum pedido neste estado" : "Ainda não chegou nenhum pedido"
            }
            emptyDescription="Os pedidos enviados pelo formulário do site aparecem aqui e avisam a equipe."
            noResultsDescription="Tente outro nome, email, telefone ou termo da mensagem."
          />
        }
      />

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
              onChanged={refreshAll}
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

  // Reaching out to someone who is still «new» moves the request on, so nobody has to remember.
  async function markContacted() {
    if (request.status !== "new") return;
    const result = await updateCustomRequest({
      data: {
        id: request.id,
        status: "contacted",
        note: request.internalNote ?? "",
        version: request.version,
      },
    }).catch(() => null);
    if (result?.ok) {
      toast.success("Pedido marcado como «Em conversa».");
      await onChanged();
    }
  }
  // Closing the panel with an edited status or note asks first, like every other form.
  useUnsavedChanges(status !== request.status || note !== (request.internalNote ?? ""));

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
              <a href={`mailto:${request.email}`} onClick={() => void markContacted()}>
                <Mail aria-hidden />
                {request.email}
              </a>
            </Button>
          ) : null}
          {request.phone ? (
            <Button asChild variant="outline" size="sm">
              <a
                href={whatsappOf(request)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void markContacted()}
              >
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
          label="Nota interna"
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
            <Save aria-hidden="true" />
            {busy ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </form>
    </div>
  );
}

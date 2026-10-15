import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  CornerDownRight,
  Pencil,
  Plus,
  Save,
  Search,
  SearchX,
  Signpost,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import {
  deleteSiteRedirect,
  listSiteRedirects,
  saveSiteRedirect,
} from "@/lib/cms/redirects/redirects.functions";
import { saveRedirectSchema } from "@/lib/shared/content/schemas";
import type { SiteRedirect } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";

const PAGE_SIZE = 20;

export const Route = createFileRoute("/admin/_app/(cms)/site/redirects")({
  head: adminHead("Redirecionamentos"),
  validateSearch: (
    search: Record<string, unknown>,
  ): { q?: string | undefined; page?: number | undefined } => {
    const page = Number(search["page"]);
    return {
      q:
        typeof search["q"] === "string" && search["q"].trim()
          ? search["q"].trim().slice(0, 80)
          : undefined,
      page: Number.isInteger(page) && page > 1 ? page : undefined,
    };
  },
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  component: RedirectsPage,
});

const statusLabels = { 301: "Permanente (301)", 302: "Temporário (302)" } as const;

function RedirectsPage() {
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, "site.settings");
  const [editing, setEditing] = useState<SiteRedirect | "new" | null>(null);
  const [removing, setRemoving] = useState<SiteRedirect | null>(null);
  const { busy, run } = useServerAction();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const page = search.page ?? 1;
  const [text, setText] = useState(search.q ?? "");
  const debounced = useDebouncedValue(text.trim(), 300);
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["site-redirects"],
    queryFn: () => listSiteRedirects(),
  });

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

  // The list comes whole; it is searched and paged here.
  const filtered = useMemo(() => {
    if (!data?.ok) return [];
    const needle = (search.q ?? "").toLowerCase();
    return data.redirects.filter(
      (item) =>
        !needle ||
        item.from.toLowerCase().includes(needle) ||
        item.to.toLowerCase().includes(needle) ||
        (item.note ?? "").toLowerCase().includes(needle),
    );
  }, [data, search.q]);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Redirecionamentos"
        description="Endereços antigos que devem continuar a funcionar, levando para o lugar certo. Aplicam-se ao publicar."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Redirecionamentos" }]}
        actions={
          <>
            <InfoTip label="Sobre os redirecionamentos">
              Os endereços das coleções não mudam (vêm do ERP e são fixos) e as páginas também não:
              use isto para endereços de um site anterior ou de campanhas. Não é possível
              redirecionar as páginas do próprio site nem criar cadeias (um destino que também seja
              redirecionado).
            </InfoTip>
            {canEdit ? (
              <Button type="button" variant="outline" onClick={() => setEditing("new")}>
                <Plus aria-hidden />
                Novo redirecionamento
              </Button>
            ) : null}
            <PublishButton />
          </>
        }
      />

      {isLoading ? (
        <ListSkeleton rows={3} height="h-16" />
      ) : !data?.ok ? (
        <EmptyState
          title="Não foi possível carregar os redirecionamentos"
          description={data?.message ?? "Tente novamente."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : data.redirects.length === 0 ? (
        <EmptyState
          icon={CornerDownRight}
          title="Ainda não há redirecionamentos"
          description="Quando um endereço antigo tiver de levar a outro lado, crie aqui o redirecionamento."
        />
      ) : (
        <>
          <div className="relative max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Pesquisar redirecionamentos"
              placeholder="Endereço antigo, destino ou nota"
              className="h-11 pl-9 md:h-10"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Nenhum redirecionamento encontrado"
              description="Nenhum redirecionamento corresponde à pesquisa."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setText("");
                    void navigate({ search: {}, replace: true });
                  }}
                >
                  Limpar pesquisa
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2" aria-busy={isFetching}>
              {visible.map((redirect) => (
                <SectionCard
                  padding="xs"
                  as="li"
                  className="flex flex-wrap items-center gap-3"
                  key={redirect.id}
                >
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                      <code className="rounded bg-areia-escura px-1.5 py-0.5">{redirect.from}</code>
                      <ArrowRight className="size-4 text-muted-foreground" aria-label="vai para" />
                      <code className="break-all rounded bg-areia-escura px-1.5 py-0.5">
                        {redirect.to}
                      </code>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {statusLabels[redirect.status]}
                      {redirect.note ? ` · ${redirect.note}` : ""}
                    </p>
                  </div>
                  {canEdit ? (
                    <div className="ml-auto flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${redirect.from}`}
                        onClick={() => setEditing(redirect)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Excluir ${redirect.from}`}
                        onClick={() => setRemoving(redirect)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </SectionCard>
              ))}
            </ul>
          )}
          {filtered.length > 0 ? (
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              onPageChange={(next) =>
                void navigate({
                  search: (current) => ({ ...current, page: next > 1 ? next : undefined }),
                })
              }
            />
          ) : null}
        </>
      )}

      {editing ? (
        <RedirectDialog
          redirect={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refetch();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Excluir o redirecionamento de ${removing?.from ?? ""}?`}
        description="O endereço antigo deixa de levar a outro lado a partir da próxima publicação."
        confirmLabel="Excluir"
        destructive
        busy={busy}
        onConfirm={() =>
          removing
            ? run(() => deleteSiteRedirect({ data: { id: removing.id } }), {
                success: "Redirecionamento excluído. Publique para o aplicar.",
                after: () => void refetch(),
              })
            : false
        }
      />
    </div>
  );
}

function RedirectDialog({
  redirect,
  onClose,
  onSaved,
}: {
  redirect: SiteRedirect | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [from, setFrom] = useState(redirect?.from ?? "/");
  const [to, setTo] = useState(redirect?.to ?? "");
  const [status, setStatus] = useState<"301" | "302">(
    redirect ? (String(redirect.status) as "301" | "302") : "301",
  );
  const [note, setNote] = useState(redirect?.note ?? "");
  const { formRef, errors, error, busy, submit } = useFormSubmit();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(
      saveRedirectSchema,
      {
        id: redirect?.id ?? null,
        from,
        to,
        status: Number(status),
        note: note || undefined,
        version: redirect?.version ?? 0,
      },
      (data) => saveSiteRedirect({ data }),
      () => {
        toast.success("Redirecionamento salvo. Publique para o aplicar.");
        onSaved();
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Signpost className="size-5 text-muted-foreground" aria-hidden="true" />
            {redirect ? "Editar redirecionamento" : "Novo redirecionamento"}
          </DialogTitle>
          <DialogDescription>
            Quem abrir o endereço antigo é levado para o destino.
          </DialogDescription>
        </DialogHeader>
        <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-4">
          <TextField
            id="from"
            label="Endereço antigo"
            required
            hint="Só o caminho, por exemplo /loja/prints."
            value={from}
            onValueChange={setFrom}
            maxLength={200}
            error={errors["from"]}
            disabled={busy}
          />
          <TextField
            id="to"
            label="Destino"
            required
            hint="Um endereço do site (/catalog, /#custom) ou completo (https://…)."
            value={to}
            onValueChange={setTo}
            maxLength={500}
            error={errors["to"]}
            disabled={busy}
          />
          <SelectField
            id="status"
            label="Tipo"
            value={status}
            onValueChange={(value) => setStatus(value as "301" | "302")}
            options={[
              { value: "301", label: "Permanente (301): o endereço antigo não volta" },
              { value: "302", label: "Temporário (302): por exemplo, uma campanha" },
            ]}
            disabled={busy}
          />
          <TextField
            id="note"
            label="Nota "
            value={note}
            onValueChange={setNote}
            maxLength={200}
            error={errors["note"]}
            disabled={busy}
          />
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="submit" loading={busy}>
              <Save aria-hidden="true" />
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

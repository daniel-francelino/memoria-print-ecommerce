import { Offer } from "@/lib/erp/catalog/types";
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { EyeOff, Globe, Layers, Package, Pencil, Search, SearchX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SortableList } from "@/components/cms/editor/sortable-list";
import {
  AccentDot,
  ListingStatus,
  ListingRow,
  type ListingSort,
  OrderButtons,
  PublishedSwitch,
  ShowcaseProductItem,
} from "@/components/cms/showcase/showcase-parts";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Input } from "@/components/shared/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useIdSelection } from "@/hooks/shared/use-id-selection";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import type { CatalogTab } from "@/lib/cms/common/locations";
import {
  listShowcaseCollections,
  listShowcaseProducts,
  reorderListings,
  setListingsPublished,
} from "@/lib/cms/showcase/showcase.functions";
import {
  SHOWCASE_STATES,
  accentLabels,
  showcaseStateLabels,
  type ShowcaseCollection,
  type ShowcaseState,
} from "@/lib/shared/content/types";
import { useOptimisticOrder, useSortableOrder } from "@/hooks/cms/editor/use-sortable-order";
import { QueryKey } from "@/lib/shared/query-keys";
import { Action } from "@/lib/shared/auth/actions";

const PAGE_SIZE = 20;
const ALL = "all";

type Search = {
  tab?: CatalogTab | undefined;
  q?: string | undefined;
  collection?: string | undefined;
  offer?: Offer | undefined;
  state?: ShowcaseState | undefined;
  page?: number | undefined;
};

export const Route = createFileRoute("/admin/_app/(cms)/site/catalog/")({
  head: adminHead("Vitrine do catálogo"),
  validateSearch: (search: Record<string, unknown>): Search => {
    const text = (value: unknown) =>
      typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : undefined;
    const page = Number(search["page"]);
    return {
      tab: search["tab"] === "products" ? "products" : undefined,
      q: text(search["q"]),
      collection: text(search["collection"]),
      offer: Object.values(Offer).find((value) => value === search["offer"]),
      state: SHOWCASE_STATES.find((item) => item !== "all" && item === search["state"]),
      page: Number.isInteger(page) && page > 1 ? page : undefined,
    };
  },
  beforeLoad: ({ context }) => requireAction(context, Action.Site.Catalog),
  component: ShowcasePage,
});

function ShowcasePage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const tab = search.tab ?? "collections";

  const collections = useQuery({
    queryKey: [QueryKey.SiteShowcaseCollections],
    queryFn: () => listShowcaseCollections(),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vitrine do catálogo"
        description="O que aparece no site, vindo do que já está cadastrado no ERP. Nada entra no site antes de «Publicar»."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Vitrine do catálogo" }]}
        actions={<PublishButton />}
      />

      <Tabs
        value={tab}
        onValueChange={(value) =>
          void navigate({
            search: value === "products" ? { tab: "products" } : {},
            replace: true,
          })
        }
      >
        <TabsList>
          <TabsTrigger value="collections" className="gap-2">
            <Layers className="size-4" aria-hidden="true" />
            Coleções
          </TabsTrigger>
          <TabsTrigger value="products" className="gap-2">
            <Package className="size-4" aria-hidden="true" />
            Produtos
          </TabsTrigger>
        </TabsList>
        <TabsContent value="collections" className="mt-4">
          <CollectionsTab query={collections} />
        </TabsContent>
        <TabsContent value="products" className="mt-4">
          <ProductsTab collections={collections.data?.ok ? collections.data.collections : []} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CollectionsTab({
  query,
}: {
  query: UseQueryResult<Awaited<ReturnType<typeof listShowcaseCollections>>>;
}) {
  const { data, isLoading, refetch, isFetching } = query;
  const [moving, setMoving] = useState(false);
  const collections = data?.ok ? data.collections : [];
  const onSite = collections.filter((item) => item.published);
  const others = collections.filter((item) => !item.published);
  const optimistic = useOptimisticOrder(onSite);
  const order = useSortableOrder({
    list: optimistic.shown,
    idOf: (item) => item.id,
    onChange: (next) => void persist(next.map((item) => item.id)),
  });

  if (isLoading) return <ListSkeleton rows={3} height="h-24" />;
  if (!data?.ok) {
    return (
      <EmptyState
        title="Não foi possível carregar as coleções"
        description={data?.message ?? "Tente novamente."}
        action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
      />
    );
  }
  if (data.collections.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title="Ainda não há coleções ativas"
        description="Crie e ative uma coleção no ERP para poder mostrá-la no site."
        action={
          <Button asChild variant="outline">
            <Link to="/admin/collections">Abrir coleções do ERP</Link>
          </Button>
        }
      />
    );
  }

  async function persist(ids: string[]) {
    optimistic.hold(ids);
    setMoving(true);
    try {
      const result = await reorderListings({ data: { kind: "collection", ids } });
      if (!result.ok) toast.error(result.message);
      await refetch();
    } catch {
      toast.error("Não foi possível salvar a nova ordem. Tente novamente.");
    } finally {
      optimistic.settle();
      setMoving(false);
    }
  }

  const locked = moving || isFetching;
  return (
    <SortableList order={order} as="ul" className="space-y-3">
      {[...optimistic.shown, ...others].map((item) => {
        const index = order.ids.indexOf(item.id);
        return (
          <CollectionItem
            key={item.id}
            item={item}
            onChanged={() => void refetch()}
            sort={item.published ? { count: order.ids.length, disabled: locked } : undefined}
            order={
              item.published ? (
                <OrderButtons
                  label={item.name}
                  first={index === 0}
                  last={index === order.ids.length - 1}
                  disabled={locked}
                  onMove={(direction) => order.step(index, direction)}
                />
              ) : null
            }
          />
        );
      })}
    </SortableList>
  );
}

function CollectionItem({
  item,
  onChanged,
  order,
  sort,
}: {
  item: ShowcaseCollection;
  onChanged: () => void;
  order: React.ReactNode;
  sort?: ListingSort | undefined;
}) {
  return (
    <ListingRow id={item.id} label={item.name} sort={sort}>
      {(handle) => (
        <>
          {handle}
          <MediaThumb url={item.coverUrl} alt="" className="size-16 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 basis-56 space-y-1">
            <p className="flex items-center gap-2 truncate font-medium text-foreground">
              {item.accent ? <AccentDot accent={item.accent} /> : null}
              {item.name}
              {item.accent ? (
                <span className="sr-only">(cor {accentLabels[item.accent]})</span>
              ) : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {item.productsOnSite} de {item.productsActive} produtos ativos no site
            </p>
            <ListingStatus
              kind="collection"
              id={item.id}
              published={item.published}
              active={item.status === "active"}
              missing={item.missing}
              featured={item.featured}
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            {order}
            <PublishedSwitch
              kind="collection"
              id={item.id}
              name={item.name}
              published={item.published}
              active={item.status === "active"}
              onChanged={onChanged}
            />
            <Button asChild variant="outline" size="sm">
              <Link
                to="/admin/site/catalog/collections/$collectionId"
                params={{ collectionId: item.id }}
              >
                <Pencil aria-hidden />
                Editar
              </Link>
            </Button>
          </div>
        </>
      )}
    </ListingRow>
  );
}

function ProductsTab({ collections }: { collections: ShowcaseCollection[] }) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [text, setText] = useState(search.q ?? "");
  const debounced = useDebouncedValue(text.trim(), 300);
  const page = search.page ?? 1;
  const state = search.state ?? "all";

  const setFilters = (patch: Partial<Search>) =>
    void navigate({
      search: (current) => ({ ...current, ...patch, tab: "products", page: undefined }),
      replace: true,
    });

  useEffect(() => {
    if ((search.q ?? "") !== debounced) setFilters({ q: debounced || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      QueryKey.SiteShowcaseProducts,
      search.q,
      search.collection,
      search.offer,
      state,
      page,
    ],
    queryFn: () =>
      listShowcaseProducts({
        data: {
          search: search.q,
          collection: search.collection,
          offer: search.offer,
          state,
          page,
          pageSize: PAGE_SIZE,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const filtered = Boolean(search.q || search.collection || search.offer || state !== "all");
  const selection = useIdSelection();
  const { busy: marking, run } = useServerAction();
  const rowIds = data?.ok ? data.rows.map((row) => row.id) : [];
  useEffect(() => {
    selection.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.q, search.collection, search.offer, state, page]);
  const allSelected = rowIds.length > 0 && rowIds.every((id) => selection.has(id));

  async function markSelected(published: boolean) {
    const ids = selection.selected;
    await run(() => setListingsPublished({ data: { kind: "product", ids, published } }), {
      success: (result) =>
        `${result.changed} ${result.changed === 1 ? "produto" : "produtos"} ${
          published ? "entram no site" : "saem do site"
        } na próxima publicação.${
          result.skipped > 0 ? ` ${result.skipped} não ativos no ERP foram ignorados.` : ""
        }`,
      after: async () => {
        selection.clear();
        await refetch();
      },
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
          <label htmlFor="showcase-search" className="text-sm font-medium text-foreground">
            Pesquisar
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="showcase-search"
              type="search"
              className="h-11 pl-9 md:h-10"
              placeholder="Nome ou código"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
        </div>
        <SelectField
          id="showcase-collection"
          label="Coleção"
          value={search.collection ?? ALL}
          onValueChange={(value) => setFilters({ collection: value === ALL ? undefined : value })}
          options={[
            { value: ALL, label: "Todas" },
            { value: "none", label: "Sem coleção" },
            ...collections.map((item) => ({ value: item.id, label: item.name })),
          ]}
        />
        <SelectField
          id="showcase-offer"
          label="Oferta"
          value={search.offer ?? ALL}
          onValueChange={(value) =>
            setFilters({ offer: value === ALL ? undefined : (value as Search["offer"]) })
          }
          options={[
            { value: ALL, label: "Todas" },
            { value: "authorial", label: "Autoral" },
            { value: "custom", label: "Personalizado" },
            { value: "resale", label: "Revenda" },
          ]}
        />
        <SelectField
          id="showcase-state"
          label="Situação"
          value={state}
          onValueChange={(value) =>
            setFilters({ state: value === "all" ? undefined : (value as ShowcaseState) })
          }
          options={SHOWCASE_STATES.map((item) => ({
            value: item,
            label: showcaseStateLabels[item],
          }))}
        />
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} height="h-24" />
      ) : !data?.ok ? (
        <EmptyState
          title="Não foi possível carregar os produtos"
          description={data?.message ?? "Tente novamente."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : data.total === 0 ? (
        filtered ? (
          <EmptyState
            icon={SearchX}
            title="Nenhum produto encontrado"
            description="Nenhum produto corresponde à pesquisa e aos filtros."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setText("");
                  void navigate({ search: { tab: "products" }, replace: true });
                }}
              >
                Limpar filtros
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Package}
            title="Ainda não há produtos ativos"
            description="Ative produtos no ERP para poder mostrá-los no site."
          />
        )
      ) : (
        <>
          <div className="flex min-h-11 flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Checkbox
                id="select-all-products"
                checked={allSelected}
                onCheckedChange={(checked) => selection.toggleMany(rowIds, checked === true)}
              />
              <label htmlFor="select-all-products" className="text-sm text-foreground">
                {selection.selected.length > 0
                  ? `${selection.selected.length} ${selection.selected.length === 1 ? "selecionado" : "selecionados"}`
                  : "Selecionar os desta página"}
              </label>
            </div>
            {selection.selected.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={marking}
                  onClick={() => void markSelected(true)}
                >
                  <Globe aria-hidden="true" />
                  Publicar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={marking}
                  onClick={() => void markSelected(false)}
                >
                  <EyeOff aria-hidden="true" />
                  Despublicar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={marking}
                  onClick={selection.clear}
                >
                  <X aria-hidden="true" />
                  Limpar seleção
                </Button>
              </div>
            ) : null}
          </div>
          <ul className="space-y-3" aria-busy={isFetching}>
            {data.rows.map((row) => (
              <ShowcaseProductItem
                key={row.id}
                row={row}
                onChanged={() => void refetch()}
                select={{
                  checked: selection.has(row.id),
                  onChange: (checked) => selection.toggle(row.id, checked),
                }}
              />
            ))}
          </ul>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={data.total}
            disabled={isFetching}
            onPageChange={(next) =>
              void navigate({
                search: (current) => ({ ...current, page: next > 1 ? next : undefined }),
              })
            }
          />
        </>
      )}
    </div>
  );
}

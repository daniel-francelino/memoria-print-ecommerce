import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Database, ExternalLink, Globe, Package } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ImageChoices } from "@/components/cms/showcase/image-choices";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SortableList } from "@/components/cms/editor/sortable-list";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import {
  AccentDot,
  ListingStatus,
  OrderButtons,
  ShowcaseProductItem,
} from "@/components/cms/showcase/showcase-parts";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Switch } from "@/components/shared/ui/switch";
import { translatableErrors, useCmsForm } from "@/hooks/cms/settings/use-setting-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDate } from "@/lib/shared/format";
import { saveCollectionListingSchema } from "@/lib/shared/content/schemas";
import { collectionMissing } from "@/lib/cms/showcase/showcase-rules";
import {
  getShowcaseCollection,
  reorderListings,
  saveCollectionListing,
  type CoverChoice,
} from "@/lib/cms/showcase/showcase.functions";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import {
  ACCENTS,
  accentLabels,
  missingLabel,
  type Accent,
  type Language,
  type ShowcaseCollection,
  type ShowcaseProductRow,
} from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { useOptimisticOrder, useSortableOrder } from "@/hooks/cms/editor/use-sortable-order";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(cms)/site/catalog/collections/$collectionId")({
  head: adminHead("Coleção na vitrine"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.Catalog),
  loader: async ({ params }) => {
    const [result, settings] = await Promise.all([
      getShowcaseCollection({ data: { id: params.collectionId } }),
      getSiteSettings(),
    ]);
    return { result, settings };
  },
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: CollectionShowcasePage,
});

const statusLabels: Record<ShowcaseCollection["status"], string> = {
  draft: "Rascunho",
  active: "Ativa",
  archived: "Arquivada",
};

const formSchema = saveCollectionListingSchema.omit({ collectionId: true, version: true });
const NO_ACCENT = "none";

function CollectionShowcasePage() {
  const { result, settings } = Route.useLoaderData();
  const active: Language[] = settings.ok ? settings.settings.languages.value.active : ["pt"];

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Coleção na vitrine"
          breadcrumbs={[
            { label: "Site", to: "/admin/site" },
            { label: "Vitrine do catálogo", to: "/admin/site/catalog" },
            { label: "Coleção" },
          ]}
        />
        <LoaderError title="Não foi possível abrir a coleção" message={result.message} />
      </div>
    );
  }

  const { collection, products, covers } = result;
  return (
    <div className="space-y-6">
      <PageHeader
        title={collection.name}
        description="Como a coleção aparece no site. Nome, endereço e estado vêm do ERP."
        breadcrumbs={[
          { label: "Site", to: "/admin/site" },
          { label: "Vitrine do catálogo", to: "/admin/site/catalog" },
          { label: collection.name },
        ]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />

      <ErpSummary collection={collection} />

      <CollectionForm
        key={collection.version}
        collection={collection}
        covers={covers}
        active={active}
      />

      <CollectionProducts products={products} />
    </div>
  );
}

function ErpSummary({ collection }: { collection: ShowcaseCollection }) {
  return (
    <SectionCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Database className="size-5 text-muted-foreground" aria-hidden="true" />
          No ERP
        </h2>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/collections/$collectionId" params={{ collectionId: collection.id }}>
            <ExternalLink aria-hidden />
            Editar no ERP
          </Link>
        </Button>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Estado</dt>
          <dd className="text-foreground">{statusLabels[collection.status]}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Endereço</dt>
          <dd className="truncate text-foreground">{collection.slug}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Lançamento</dt>
          <dd className="text-foreground">
            {collection.launchDate ? formatDate(collection.launchDate) : "—"}
          </dd>
        </div>
      </dl>
      <ListingStatus
        kind="collection"
        id={collection.id}
        published={collection.published}
        active={collection.status === "active"}
        missing={collection.missing}
        featured={collection.featured}
        notice={
          collection.status !== "active"
            ? "Esta coleção não está ativa no ERP: só pode sair do site, não entrar."
            : undefined
        }
      />
    </SectionCard>
  );
}

function CollectionForm({
  collection,
  covers,
  active,
}: {
  collection: ShowcaseCollection;
  covers: CoverChoice[];
  active: Language[];
}) {
  const form = useCmsForm({
    initial: {
      published: collection.published,
      featured: collection.featured,
      accent: collection.accent,
      description: collection.descriptionRaw,
      coverVersionId: collection.coverCustom ? collection.coverVersionId : null,
    },
    schema: formSchema,
    save: (value) =>
      saveCollectionListing({
        data: { ...value, collectionId: collection.id, version: collection.version },
      }),
  });
  const disabled = form.busy;
  const canTurnOn = collection.status === "active" || collection.published;
  const erpCover = covers.find((choice) => choice.source === "Capa no ERP") ?? null;
  const hasCover = form.value.coverVersionId
    ? covers.some((choice) => choice.versionId === form.value.coverVersionId)
    : Boolean(erpCover);
  const missing = collectionMissing(
    form.value.description,
    { description: collection.erpDescription, hasCover },
    active,
  );

  return (
    <SettingFormCard
      form={form}
      icon={Globe}
      title="No site"
      description="Textos e aparência da coleção no site, por idioma."
      canEdit
      languages={active}
    >
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        <div className="flex min-h-11 items-center gap-3">
          <Switch
            id="published"
            checked={form.value.published}
            disabled={disabled || (!form.value.published && !canTurnOn)}
            onCheckedChange={(published) => form.update({ published })}
          />
          <Label htmlFor="published" className="font-normal">
            {form.value.published ? "Despublicar" : "Publicar"}
          </Label>
          {missing.length > 0 ? (
            <WarningTip
              tone="error"
              label={`Para poder ser publicada falta: ${missing.map(missingLabel).join(", ")}.`}
            />
          ) : null}
        </div>
        <div className="flex min-h-11 items-center gap-3">
          <Switch
            id="featured"
            checked={form.value.featured}
            disabled={disabled}
            onCheckedChange={(featured) => form.update({ featured })}
          />
          <Label htmlFor="featured" className="font-normal">
            Destaque na página inicial
          </Label>
        </div>
      </div>

      <div className="max-w-xs space-y-1.5">
        <Label htmlFor="accent">Cor de destaque</Label>
        <Select
          value={form.value.accent ?? NO_ACCENT}
          disabled={disabled}
          onValueChange={(value) =>
            form.update({ accent: value === NO_ACCENT ? null : (value as Accent) })
          }
        >
          <SelectTrigger id="accent">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ACCENT}>Sem cor de destaque</SelectItem>
            {ACCENTS.map((accent) => (
              <SelectItem key={accent} value={accent}>
                <span className="flex items-center gap-2">
                  <AccentDot accent={accent} />
                  {accentLabels[accent]}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Só as cores da paleta da marca.</p>
      </div>

      <TranslatableField
        id="description"
        label="Descrição pública"
        hint="Em branco em português: usa a descrição do ERP."
        rows={3}
        maxLength={600}
        value={form.value.description}
        placeholders={collection.erpDescription ? { pt: collection.erpDescription } : {}}
        onChange={(lang, text) =>
          form.update({ description: { ...form.value.description, [lang]: text } })
        }
        activeLanguages={active}
        errors={translatableErrors(form.errors, "description")}
        disabled={disabled}
      />

      <ImageChoices
        label="Capa"
        hint="A capa do ERP ou uma imagem de um dos produtos da coleção."
        value={form.value.coverVersionId}
        onChange={(coverVersionId) => form.update({ coverVersionId })}
        defaultOption={{
          label: "Capa do ERP",
          picture: erpCover,
          emptyText: "A coleção não tem capa no ERP",
        }}
        choices={covers.filter((choice) => choice !== erpCover)}
        error={form.errors["coverVersionId"]}
        disabled={disabled}
      />
    </SettingFormCard>
  );
}

function CollectionProducts({ products }: { products: ShowcaseProductRow[] }) {
  const router = useRouter();
  const [moving, setMoving] = useState(false);
  const onSite = products
    .filter((row) => row.published)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "pt"));
  const others = products.filter((row) => !row.published);
  const optimistic = useOptimisticOrder(onSite);
  const order = useSortableOrder({
    list: optimistic.shown,
    idOf: (row) => row.id,
    onChange: (next) => void persist(next.map((row) => row.id)),
  });
  const refresh = () => router.invalidate();

  async function persist(ids: string[]) {
    optimistic.hold(ids);
    setMoving(true);
    try {
      const result = await reorderListings({ data: { kind: "product", ids } });
      if (!result.ok) toast.error(result.message);
      await refresh();
    } catch {
      toast.error("Não foi possível salvar a nova ordem. Tente novamente.");
    } finally {
      optimistic.settle();
      setMoving(false);
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <Package className="size-5 text-muted-foreground" aria-hidden="true" />
        Produtos da coleção
      </h2>
      {products.length === 0 ? (
        <EmptyState
          title="Sem produtos ativos"
          description="Os produtos ativos desta coleção no ERP aparecem aqui."
        />
      ) : (
        <SortableList order={order} as="ul" className="space-y-3">
          {[...optimistic.shown, ...others].map((row) => {
            const index = order.ids.indexOf(row.id);
            return (
              <ShowcaseProductItem
                key={row.id}
                row={row}
                showCollection={false}
                onChanged={refresh}
                sort={row.published ? { count: order.ids.length, disabled: moving } : undefined}
                order={
                  row.published ? (
                    <OrderButtons
                      label={row.title.pt || row.name}
                      first={index === 0}
                      last={index === order.ids.length - 1}
                      disabled={moving}
                      onMove={(direction) => order.step(index, direction)}
                    />
                  ) : null
                }
              />
            );
          })}
        </SortableList>
      )}
    </section>
  );
}

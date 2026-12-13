import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Database, ExternalLink, Eye, Globe } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PageHeader } from "@/components/shared/admin/page-header";
import { FormSkeleton, PageSkeleton } from "@/components/shared/admin/skeletons";
import { ImageChoices } from "@/components/cms/showcase/image-choices";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { ListingStatus } from "@/components/cms/showcase/showcase-parts";
import { ProductDescriptionField } from "@/components/cms/showcase/product-description-field";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { PrintCard } from "@/components/site/print/print-card";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { translatableErrors, useCmsForm } from "@/hooks/cms/settings/use-setting-form";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatMoney } from "@/lib/shared/format";
import { LANGUAGE_LABELS } from "@/lib/shared/language";
import { getProductGallery } from "@/lib/erp/catalog/media-links.functions";
import type { GalleryImage } from "@/lib/shared/media/types";
import { readDescription } from "@/lib/shared/content/product-description";
import { emptyRich } from "@/lib/shared/content/richtext";
import { saveProductListingSchema } from "@/lib/shared/content/schemas";
import { productMissing } from "@/lib/cms/showcase/showcase-rules";
import { getShowcaseProduct, saveProductListing } from "@/lib/cms/showcase/showcase.functions";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import {
  missingLabel,
  type Language,
  type ShowcaseProduct,
  type SiteSettingsRecords,
  type Translatable,
} from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { SectionCard } from "@/components/shared/admin/section-card";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(cms)/site/catalog/products/$productId")({
  head: adminHead("Produto na vitrine"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.Catalog),
  loader: async ({ params }) => {
    const [result, settings] = await Promise.all([
      getShowcaseProduct({ data: { id: params.productId } }),
      getSiteSettings(),
    ]);
    return { result, settings };
  },
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: ProductShowcasePage,
});

const statusLabels: Record<ShowcaseProduct["status"], string> = {
  draft: "Rascunho",
  active: "Ativo",
  archived: "Arquivado",
};

const offerLabels: Record<ShowcaseProduct["offer"], string> = {
  authorial: "Autoral",
  custom: "Personalizado",
  resale: "Revenda",
};

const PREVIEW_CTA: Record<"pt" | "en" | "es", string> = {
  pt: "Quero este print",
  en: "I want this print",
  es: "Quiero este print",
};

const formSchema = saveProductListingSchema.omit({ productId: true, version: true });

function ProductShowcasePage() {
  const { result, settings } = Route.useLoaderData();
  const { productId } = Route.useParams();
  const gallery = useQuery({
    queryKey: [QueryKey.SiteProductGallery, productId],
    queryFn: () => getProductGallery({ data: { productId } }),
  });

  const crumbs = [
    { label: "Site", to: "/admin/site" as const },
    { label: "Vitrine do catálogo", to: "/admin/site/catalog" as const },
  ];

  if (!result.ok || !settings.ok) {
    return (
      <div className="space-y-6">
        <PageHeader title="Produto na vitrine" breadcrumbs={[...crumbs, { label: "Produto" }]} />
        <LoaderError
          title="Não foi possível abrir o produto"
          message={!result.ok ? result.message : !settings.ok ? settings.message : ""}
        />
      </div>
    );
  }

  const { product } = result;
  return (
    <div className="space-y-6">
      <PageHeader
        title={product.titleRaw.pt || product.name}
        description="Como o produto aparece no site. Nome, preços e imagens vêm do ERP."
        breadcrumbs={[...crumbs, { label: product.name }]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />
      <ErpSummary product={product} />
      {gallery.isLoading ? (
        <FormSkeleton fields={4} />
      ) : !gallery.data?.ok ? (
        <EmptyState
          title="Não foi possível carregar as imagens do produto"
          description={gallery.data?.message ?? "Tente novamente."}
        />
      ) : (
        <ProductForm
          key={product.version}
          product={product}
          images={gallery.data.images}
          settings={settings.settings}
        />
      )}
    </div>
  );
}

function ErpSummary({ product }: { product: ShowcaseProduct }) {
  return (
    <SectionCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Database className="size-5 text-muted-foreground" aria-hidden="true" />
          No ERP
        </h2>
        <Link
          to="/admin/products/$productId"
          params={{ productId: product.id }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border px-3 text-sm text-foreground hover:bg-accent"
        >
          <ExternalLink className="size-4" aria-hidden />
          Editar no ERP
        </Link>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Nome e código</dt>
          <dd className="text-foreground">
            {product.name} · {product.artCode}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Coleção</dt>
          <dd className="text-foreground">
            <span className="inline-flex items-center gap-1.5">
              {product.collectionName ?? "Sem coleção"}
              {product.collectionName && !product.collectionOnSite ? (
                <WarningTip label="A coleção não está no site." />
              ) : null}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Categoria · oferta · estado</dt>
          <dd className="text-foreground">
            {product.categoryName} · {offerLabels[product.offer]} · {statusLabels[product.status]}
          </dd>
        </div>
      </dl>
      <ListingStatus
        kind="product"
        id={product.id}
        published={product.published}
        active={product.status === "active"}
        missing={product.missing}
        featured={product.featured}
        notice={
          product.status !== "active"
            ? "Este produto não está ativo no ERP: só pode sair do site, não entrar."
            : undefined
        }
      />
    </SectionCard>
  );
}

function ProductForm({
  product,
  images,
  settings,
}: {
  product: ShowcaseProduct;
  images: GalleryImage[];
  settings: SiteSettingsRecords;
}) {
  const auth = Route.useRouteContext().auth;
  const canSeePrices = can(auth, Action.Variants.View);
  const active = settings.languages.value.active;
  const form = useCmsForm({
    initial: {
      published: product.published,
      featured: product.featured,
      title: product.titleRaw,
      text: product.textRaw,
      alt: product.altRaw,
      description: readDescription(product.descriptionRaw) ?? emptyRich(),
      imageVersionId: product.imageCustom ? product.imageVersionId : null,
      showPrice: product.showPrice,
    },
    schema: formSchema,
    save: (value) =>
      saveProductListing({ data: { ...value, productId: product.id, version: product.version } }),
  });
  const disabled = form.busy;
  const canTurnOn = product.status === "active" || product.published;

  const primary = images.find((image) => image.role === "primary") ?? null;
  const chosen = form.value.imageVersionId
    ? (images.find((image) => image.versionId === form.value.imageVersionId) ?? null)
    : primary;
  const imageMissing = form.value.imageVersionId !== null && !chosen;
  const erpAlt = chosen?.alt || null;
  const missing = productMissing(
    form.value,
    { name: product.name, alt: erpAlt, hasImage: Boolean(chosen) },
    active,
  );

  const setText = (field: "title" | "text" | "alt") => (lang: Language, text: string) =>
    form.update({ [field]: { ...form.value[field], [lang]: text } });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <SettingFormCard
        form={form}
        icon={Globe}
        title="No site"
        description="Textos por idioma, imagem e preço do produto no site."
        canEdit
        languages={active}
      >
        <div className="flex flex-wrap gap-x-8 gap-y-2">
          <div className="flex min-h-11 items-center gap-3">
            <WhyDisabled
              reason={
                !form.value.published && !canTurnOn
                  ? "Só produtos ativos no ERP podem entrar no site."
                  : null
              }
            >
              <Switch
                id="published"
                checked={form.value.published}
                disabled={disabled || (!form.value.published && !canTurnOn)}
                onCheckedChange={(published) => form.update({ published })}
              />
            </WhyDisabled>
            <Label htmlFor="published" className="font-normal">
              {form.value.published ? "Despublicar" : "Publicar"}
            </Label>
            {missing.length > 0 ? (
              <WarningTip
                tone="error"
                label={`Para poder ser publicado falta: ${missing.map(missingLabel).join(", ")}.`}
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
              Destaque
            </Label>
          </div>
        </div>

        <TranslatableField
          id="title"
          label="Título"
          hint="Em branco em português: usa o nome do ERP."
          maxLength={80}
          value={form.value.title}
          placeholders={{ pt: product.name }}
          onChange={setText("title")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "title")}
          disabled={disabled}
        />
        <TranslatableField
          id="text"
          label="Texto curto"
          hint="Uma ou duas frases sob o título. Depois de escrito, é preciso em todos os idiomas ativos."
          rows={2}
          maxLength={300}
          value={form.value.text}
          onChange={setText("text")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "text")}
          disabled={disabled}
        />

        <ProductDescriptionField
          value={form.value.description}
          onChange={(description) => form.update({ description })}
          activeLanguages={active}
          errors={form.errors}
          disabled={disabled}
        />

        <ImageChoices
          label="Imagem do site"
          hint="Uma das imagens da galeria do produto no ERP."
          value={form.value.imageVersionId}
          onChange={(imageVersionId) => form.update({ imageVersionId })}
          defaultOption={{
            label: "Imagem principal",
            picture: primary,
            emptyText: "O produto não tem imagem principal no ERP",
          }}
          choices={images
            .filter((image) => image.role !== "primary")
            .map((image) => ({
              versionId: image.versionId,
              source: image.title || "Imagem da galeria",
              thumbUrl: image.thumbUrl,
              width: image.width,
              height: image.height,
            }))}
          error={
            imageMissing
              ? "A imagem escolhida não está mais na galeria do produto. Escolha outra."
              : form.errors["imageVersionId"]
          }
          disabled={disabled}
        />

        <TranslatableField
          id="alt"
          label="Texto alternativo da imagem"
          hint="Descreve a imagem para quem não a vê. Em branco em português: usa o do ERP."
          maxLength={200}
          value={form.value.alt}
          placeholders={erpAlt ? { pt: erpAlt } : {}}
          onChange={setText("alt")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "alt")}
          disabled={disabled}
        />

        <PriceField
          canSeePrices={canSeePrices}
          showPrice={form.value.showPrice}
          onChange={(showPrice) => form.update({ showPrice })}
          product={product}
          disabled={disabled}
        />
      </SettingFormCard>

      <CardPreview
        title={form.value.title}
        text={form.value.text}
        alt={{ ...form.value.alt, pt: form.value.alt.pt || (erpAlt ?? "") }}
        name={product.name}
        image={chosen}
        active={active}
        settings={settings}
      />
    </div>
  );
}

function PriceField({
  canSeePrices,
  showPrice,
  onChange,
  product,
  disabled,
}: {
  canSeePrices: boolean;
  showPrice: boolean;
  onChange: (value: boolean) => void;
  product: ShowcaseProduct;
  disabled: boolean;
}) {
  if (!canSeePrices) {
    return (
      <p className="text-sm text-muted-foreground">
        Preço no site: {showPrice ? "visível" : "escondido"}. Seu perfil não permite ver nem alterar
        preços.
      </p>
    );
  }
  const stale =
    product.publishedPriceCents !== null && product.publishedPriceCents !== product.priceCents;
  return (
    <div className="space-y-1">
      <div className="flex min-h-11 items-center gap-3">
        <Switch id="showPrice" checked={showPrice} disabled={disabled} onCheckedChange={onChange} />
        <Label htmlFor="showPrice" className="font-normal">
          Mostrar «desde {product.priceCents !== null ? formatMoney(product.priceCents) : "—"}» no
          site
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">
        Escondido por padrão. O valor é o menor preço das variações ativas e fica fixo até a próxima
        publicação.
        {stale && product.publishedPriceCents !== null
          ? ` Preço desatualizado: o site mostra ${formatMoney(product.publishedPriceCents)}.`
          : ""}
      </p>
    </div>
  );
}

function CardPreview({
  title,
  text,
  alt,
  name,
  image,
  active,
  settings,
}: {
  title: Translatable;
  text: Translatable;
  alt: Translatable;
  name: string;
  image: GalleryImage | null;
  active: Language[];
  settings: SiteSettingsRecords;
}) {
  const [lang, setLang] = useState<Language>("pt");
  const resolvedTitle = { ...title, pt: title.pt || name };
  const message = settings.message_templates.value.perPrint[lang].replaceAll(
    "{{print}}",
    resolvedTitle[lang],
  );
  const ctaHref = `https://wa.me/${settings.contacts.value.whatsapp}?text=${encodeURIComponent(message)}`;

  return (
    <SectionCard
      title="Pré-visualização"
      icon={Eye}
      as="aside"
      className="h-fit space-y-3 lg:sticky lg:top-20"
    >
      <div role="group" aria-label="Idioma da pré-visualização" className="flex flex-wrap gap-1">
        {active.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={item === lang}
            onClick={() => setLang(item)}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs",
              item === lang
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-foreground hover:bg-accent",
            )}
          >
            {LANGUAGE_LABELS[item]}
          </button>
        ))}
      </div>
      <div className="rounded-xl bg-areia p-4">
        {image?.displayUrl && image.width && image.height ? (
          <PrintCard
            print={{
              id: "preview",
              title: resolvedTitle,
              text,
              alt,
              image: image.displayUrl,
              format: { width: image.width, height: image.height },
            }}
            language={lang}
            ctaHref={ctaHref}
            ctaLabel={PREVIEW_CTA[lang]}
          />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Sem imagem para mostrar.
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Mostra o conteúdo ainda não salvo. O botão usa a mensagem «Quero este print» das
        configurações.
      </p>
    </SectionCard>
  );
}

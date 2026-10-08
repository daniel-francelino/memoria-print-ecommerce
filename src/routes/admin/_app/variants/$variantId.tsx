import { Link, createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { PageHeader } from "@/components/admin/page-header";
import { RecordUnavailable } from "@/components/admin/record-unavailable";
import { PageSkeleton } from "@/components/admin/skeletons";
import { VariantChangeHistory } from "@/components/catalog/variant-change-history";
import { VariantForm } from "@/components/catalog/variant-form";
import { VariantStatusActions } from "@/components/catalog/variant-status-actions";
import { ImageSlot } from "@/components/media/image-slot";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { activeStatusLabels } from "@/lib/catalog/types";
import { variantMoneyAccess } from "@/lib/catalog/variant-permissions";
import { getVariant } from "@/lib/catalog/variants.functions";
import { getVariantImage, saveVariantImage } from "@/lib/media/links.functions";

export const Route = createFileRoute("/admin/_app/variants/$variantId")({
  head: adminHead("Variação"),
  beforeLoad: ({ context }) => requireAction(context, "variants.view"),
  loader: async ({ params }) => ({
    variant: await getVariant({ data: { id: params.variantId } }),
    image: await getVariantImage({ data: { variantId: params.variantId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: VariantPage,
});

function VariantPage() {
  const { variant: result, image } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Variação indisponível"
        message={result.message}
        backTo="/admin/variants"
        backLabel="Voltar às variações"
      />
    );
  }

  const { variant, changes, canSeeCosts } = result;
  const canUpdate = can(auth, "variants.update");

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <PageHeader
        title={`${variant.productName} · ${variant.label}`}
        description={`SKU ${variant.sku}`}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Variações", to: "/admin/variants" },
          { label: variant.sku },
        ]}
        actions={
          <>
            <ActiveStatusBadge status={variant.status} label={activeStatusLabels[variant.status]} />
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/products/$productId" params={{ productId: variant.productId }}>
                <Package aria-hidden="true" />
                Ver produto
              </Link>
            </Button>
            <VariantStatusActions variant={variant} />
          </>
        }
      />

      <VariantForm
        key={`${variant.id}-${variant.version}`}
        variant={variant}
        canEdit={canUpdate}
        canSeeCost={canSeeCosts}
        {...variantMoneyAccess(auth)}
      />

      {image.ok ? (
        <ImageSlot
          key={variant.id}
          title="Imagem da variação"
          description="Opcional, por exemplo a cor da t-shirt. Sem imagem própria, usa-se a principal do produto."
          image={image.image}
          fallback={image.fallback}
          canEdit={canUpdate}
          canPick={can(auth, "media.view")}
          onSave={(versionId, alt) =>
            saveVariantImage({ data: { variantId: variant.id, versionId, alt } })
          }
        />
      ) : null}

      <VariantChangeHistory changes={changes} />
    </div>
  );
}

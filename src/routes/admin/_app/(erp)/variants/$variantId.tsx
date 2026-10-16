import { Link, createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { VariantChangeHistory } from "@/components/erp/catalog/variant-change-history";
import { VariantForm } from "@/components/erp/catalog/variant-form";
import { VariantStatusActions } from "@/components/erp/catalog/variant-status-actions";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { activeStatusLabels } from "@/lib/erp/catalog/types";
import { variantMoneyAccess } from "@/lib/erp/catalog/variant-permissions";
import { getVariant } from "@/lib/erp/catalog/variants.functions";
import { getVariantImage } from "@/lib/erp/catalog/media-links.functions";

export const Route = createFileRoute("/admin/_app/(erp)/variants/$variantId")({
  head: adminHead("Variação"),
  beforeLoad: ({ context }) => requireAction(context, Action.Variants.View),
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
  const canUpdate = can(auth, Action.Variants.Update);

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
        {...(image.ok
          ? {
              image: {
                initial: image.image,
                fallback: image.fallback,
                canPick: can(auth, Action.Media.View),
              },
            }
          : {})}
        {...variantMoneyAccess(auth)}
      />

      <VariantChangeHistory changes={changes} />
    </div>
  );
}

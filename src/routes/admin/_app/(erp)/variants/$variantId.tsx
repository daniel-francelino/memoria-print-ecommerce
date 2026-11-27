import { Link, createFileRoute } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { VariantExternalSupply } from "@/components/erp/catalog/variant-external-supply";
import { VariantChangeHistory } from "@/components/erp/catalog/variant-change-history";
import { VariantForm } from "@/components/erp/catalog/variant-form";
import { VariantStatusActions } from "@/components/erp/catalog/variant-status-actions";
import { Button } from "@/components/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { Action, can, canAny } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { activeStatusLabels } from "@/lib/erp/catalog/types";
import { variantMoneyAccess } from "@/lib/erp/catalog/variant-permissions";
import { getVariant } from "@/lib/erp/catalog/variants.functions";
import { getVariantImage } from "@/lib/erp/catalog/media-links.functions";

const VARIANT_TAB_DETAILS = "details";
const VARIANT_TAB_EXTERNAL = "external";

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
  const showExternal = canAny(auth, [Action.Pod.View, Action.Markets.View]);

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

      <Tabs defaultValue={VARIANT_TAB_DETAILS} className="space-y-6">
        {showExternal ? (
          <TabsList>
            <TabsTrigger value={VARIANT_TAB_DETAILS}>Dados</TabsTrigger>
            <TabsTrigger value={VARIANT_TAB_EXTERNAL}>Produção externa</TabsTrigger>
          </TabsList>
        ) : null}
        <TabsContent value={VARIANT_TAB_DETAILS} className="space-y-8">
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
        </TabsContent>
        {showExternal ? (
          <TabsContent value={VARIANT_TAB_EXTERNAL}>
            <VariantExternalSupply variantId={variant.id} supply={variant.supply} />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

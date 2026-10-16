import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { SlugBadge } from "@/components/shared/admin/slug-badge";
import { CollectionForm } from "@/components/erp/catalog/collection-form";
import { CollectionStatusActions } from "@/components/erp/catalog/collection-status-actions";
import { CollectionStatusBadge } from "@/components/erp/catalog/collection-status-badge";
import { ImageSlot } from "@/components/shared/media/image-slot";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getCollection } from "@/lib/erp/catalog/collections.functions";
import { forgetThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { getCollectionCover, saveCollectionCover } from "@/lib/erp/catalog/media-links.functions";

export const Route = createFileRoute("/admin/_app/(erp)/collections/$collectionId")({
  head: adminHead("Coleção"),
  beforeLoad: ({ context }) => requireAction(context, Action.Collections.View),
  loader: async ({ params }) => ({
    collection: await getCollection({ data: { id: params.collectionId } }),
    cover: await getCollectionCover({ data: { collectionId: params.collectionId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: CollectionPage,
});

function CollectionPage() {
  const { collection: result, cover } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Coleção indisponível"
        message={result.message}
        backTo="/admin/collections"
        backLabel="Voltar às coleções"
      />
    );
  }

  const { collection, products } = result;
  const canUpdate = can(auth, Action.Collections.Update);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      {cover.ok ? (
        <ImageSlot
          key={collection.id}
          title="Capa da coleção"
          description=""
          image={cover.cover}
          canEdit={canUpdate}
          canPick={can(auth, Action.Media.View)}
          variant="cover"
          onSave={async (versionId, alt) => {
            const saved = await saveCollectionCover({
              data: { collectionId: collection.id, versionId, alt },
            });
            if (saved.ok) forgetThumbs();
            return saved;
          }}
        />
      ) : null}
      <PageHeader
        title={collection.name}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Coleções", to: "/admin/collections" },
          { label: collection.name },
        ]}
        actions={
          <>
            <SlugBadge slug={collection.slug} />
            <CollectionStatusBadge status={collection.status} />
            <CollectionStatusActions collection={collection} />
          </>
        }
      />

      <CollectionForm
        collection={collection}
        readOnly={!canUpdate}
        products={{ items: products, visible: collection.productCount !== null }}
        canAssignProducts={can(auth, Action.Products.Update)}
      />
    </div>
  );
}

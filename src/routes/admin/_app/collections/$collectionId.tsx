import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { RecordUnavailable } from "@/components/admin/record-unavailable";
import { PageSkeleton } from "@/components/admin/skeletons";
import { SlugBadge } from "@/components/admin/slug-badge";
import { CollectionForm } from "@/components/catalog/collection-form";
import { CollectionStatusActions } from "@/components/catalog/collection-status-actions";
import { CollectionStatusBadge } from "@/components/catalog/collection-status-badge";
import { ImageSlot } from "@/components/media/image-slot";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { getCollection } from "@/lib/catalog/collections.functions";
import { forgetThumbs } from "@/hooks/use-thumbs";
import { getCollectionCover, saveCollectionCover } from "@/lib/media/links.functions";

export const Route = createFileRoute("/admin/_app/collections/$collectionId")({
  head: adminHead("Coleção"),
  beforeLoad: ({ context }) => requireAction(context, "collections.view"),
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
  const canUpdate = can(auth, "collections.update");

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      {cover.ok ? (
        <ImageSlot
          key={collection.id}
          title="Capa da coleção"
          description=""
          image={cover.cover}
          canEdit={canUpdate}
          canPick={can(auth, "media.view")}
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
        canAssignProducts={can(auth, "products.update")}
      />
    </div>
  );
}

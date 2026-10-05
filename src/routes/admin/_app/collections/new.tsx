import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { CollectionForm } from "@/components/catalog/collection-form";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";

export const Route = createFileRoute("/admin/_app/collections/new")({
  head: adminHead("Nova coleção"),
  beforeLoad: ({ context }) => requireAction(context, "collections.create"),
  component: NewCollectionPage,
});

function NewCollectionPage() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        title="Nova coleção"
        description="A coleção nasce como rascunho. Depois pode associar produtos e ativá-la."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Coleções", to: "/admin/collections" },
          { label: "Nova coleção" },
        ]}
      />
      <CollectionForm />
    </div>
  );
}

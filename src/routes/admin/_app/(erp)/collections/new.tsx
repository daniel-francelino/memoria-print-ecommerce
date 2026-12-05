import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { CollectionForm } from "@/components/erp/catalog/collection-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/collections/new")({
  head: adminHead("Nova coleção"),
  beforeLoad: ({ context }) => requireAction(context, Action.Collections.Create),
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

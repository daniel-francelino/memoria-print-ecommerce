import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { FairForm } from "@/components/fairs/fair-form";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { listAssignees } from "@/lib/orders/orders.functions";

export const Route = createFileRoute("/admin/_app/fairs/new")({
  head: adminHead("Nova feira"),
  beforeLoad: ({ context }) => requireAction(context, "fairs.create"),
  loader: () => listAssignees(),
  pendingComponent: () => <PageSkeleton />,
  component: NewFairPage,
});

function NewFairPage() {
  const assignees = Route.useLoaderData();
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Nova feira"
        description="Pode começar só com o nome. Para confirmar a participação são precisos datas, local e responsável."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Feiras", to: "/admin/fairs" },
          { label: "Nova" },
        ]}
      />
      <FairForm assignees={assignees.ok ? assignees.assignees : []} />
    </div>
  );
}

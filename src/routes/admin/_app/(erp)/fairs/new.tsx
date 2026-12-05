import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { FairForm } from "@/components/erp/fairs/fair-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { listAssignees } from "@/lib/erp/orders/orders.functions";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/fairs/new")({
  head: adminHead("Nova feira"),
  beforeLoad: ({ context }) => requireAction(context, Action.Fairs.Create),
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

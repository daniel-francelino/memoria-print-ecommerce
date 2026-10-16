import { createFileRoute } from "@tanstack/react-router";
import {
  Boxes,
  ClipboardList,
  ListChecks,
  Scale,
  ShoppingBag,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import {
  ArchivedBadge,
  BalancePendingBadge,
  FairStatusBadge,
} from "@/components/erp/fairs/fair-status-badge";
import { FairForm } from "@/components/erp/fairs/fair-form";
import { FairStatusActions } from "@/components/erp/fairs/fair-status-actions";
import {
  FairActivity,
  FairBalancePanel,
  FairBudget,
  FairHistory,
  FairStock,
  FairTasks,
} from "@/components/erp/fairs/fair-panels";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getFair } from "@/lib/erp/fairs/fairs.functions";
import { fairTitle, FairStatus } from "@/lib/erp/fairs/types";
import { formatDate } from "@/lib/shared/format";
import { listAssignees } from "@/lib/erp/orders/orders.functions";

export const Route = createFileRoute("/admin/_app/(erp)/fairs/$fairId")({
  head: adminHead("Feira"),
  beforeLoad: ({ context }) => requireAction(context, Action.Fairs.View),
  loader: async ({ params }) => ({
    fair: await getFair({ data: { id: params.fairId } }),
    assignees: await listAssignees(),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: FairPage,
});

type Tab = "summary" | "prep" | "stock" | "activity" | "balance";
const tabLabels: Record<Tab, string> = {
  summary: "Resumo",
  prep: "Preparação",
  stock: "Estoque",
  activity: "Vendas e encomendas",
  balance: "Balanço",
};
const tabIcons: Record<Tab, LucideIcon> = {
  summary: ClipboardList,
  prep: ListChecks,
  stock: Boxes,
  activity: ShoppingBag,
  balance: Scale,
};

function FairPage() {
  const { fair: result, assignees: assigneesResult } = Route.useLoaderData();
  const auth = useAuth();
  const [tab, setTab] = useState<Tab>("summary");

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Feira indisponível"
        message={result.message}
        backTo="/admin/fairs"
        backLabel="Voltar às feiras"
      />
    );
  }

  const { fair } = result;
  const assignees = assigneesResult.ok ? assigneesResult.assignees : [];
  const closed = fair.status === FairStatus.Cancelled || fair.status === FairStatus.Rejected;
  const tabs = Object.keys(tabLabels) as Tab[];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title={fairTitle(fair)}
        description={
          fair.startsOn
            ? `${formatDate(fair.startsOn)}${fair.endsOn && fair.endsOn !== fair.startsOn ? ` a ${formatDate(fair.endsOn)}` : ""}${fair.venueName ? ` · ${fair.venueName}` : ""}`
            : "Datas por definir."
        }
        breadcrumbs={[
          { label: "Operação" },
          { label: "Feiras", to: "/admin/fairs" },
          { label: fair.name },
        ]}
        actions={
          <>
            {fair.status === FairStatus.Held && !fair.balanceClosedAt ? (
              <BalancePendingBadge />
            ) : null}
            {fair.archived ? <ArchivedBadge /> : null}
            <FairStatusBadge status={fair.status} />
            <FairStatusActions fair={fair} />
          </>
        }
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <TabsList className="h-auto flex-wrap justify-start" aria-label="Áreas da feira">
          {tabs.map((key) => {
            const Icon = tabIcons[key];
            return (
              <TabsTrigger key={key} value={key} className="gap-1.5">
                <Icon className="size-3.5" aria-hidden="true" />
                {tabLabels[key]}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {tab === "summary" ? (
        <FairForm
          fair={fair}
          assignees={assignees}
          readOnly={closed || !can(auth, Action.Fairs.Update)}
        />
      ) : tab === "prep" ? (
        <>
          <FairTasks fair={fair} assignees={assignees} />
          <FairBudget fair={fair} />
        </>
      ) : tab === "stock" ? (
        <FairStock fair={fair} />
      ) : tab === "activity" ? (
        <FairActivity fair={fair} />
      ) : (
        <>
          <FairBalancePanel fair={fair} />
          <FairHistory fair={fair} />
        </>
      )}
    </div>
  );
}

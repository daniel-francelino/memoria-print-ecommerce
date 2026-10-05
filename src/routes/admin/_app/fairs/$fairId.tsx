import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { FairForm } from "@/components/fairs/fair-form";
import {
  FairActions,
  FairActivity,
  FairBalancePanel,
  FairBudget,
  FairHistory,
  FairStock,
  FairTasks,
} from "@/components/fairs/fair-panels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { getFair } from "@/lib/fairs/fairs.functions";
import { fairStatusLabels, fairTitle } from "@/lib/fairs/types";
import { formatDate } from "@/lib/format";
import { listAssignees } from "@/lib/orders/orders.functions";

export const Route = createFileRoute("/admin/_app/fairs/$fairId")({
  head: adminHead("Feira"),
  beforeLoad: ({ context }) => requireAction(context, "fairs.view"),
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
  stock: "Stock",
  activity: "Vendas e encomendas",
  balance: "Balanço",
};

function FairPage() {
  const { fair: result, assignees: assigneesResult } = Route.useLoaderData();
  const auth = useAuth();
  const [tab, setTab] = useState<Tab>("summary");

  if (!result.ok) {
    return (
      <EmptyState
        title="Feira indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/fairs">Voltar às feiras</Link>
          </Button>
        }
      />
    );
  }

  const { fair } = result;
  const assignees = assigneesResult.ok ? assigneesResult.assignees : [];
  const closed = fair.status === "cancelled" || fair.status === "rejected";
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
          <div className="flex items-center gap-2">
            {fair.status === "held" && !fair.balanceClosedAt ? (
              <Badge variant="secondary">Balanço pendente</Badge>
            ) : null}
            {fair.archived ? <Badge variant="outline">Arquivada</Badge> : null}
            <Badge variant={closed ? "destructive" : "outline"}>
              {fairStatusLabels[fair.status]}
            </Badge>
          </div>
        }
      />

      <FairActions fair={fair} />

      <nav aria-label="Áreas da feira" className="flex flex-wrap gap-2">
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setTab(key)}
            className={
              tab === key
                ? "rounded-full bg-primary px-4 py-1.5 text-sm text-primary-foreground"
                : "rounded-full border border-border bg-card px-4 py-1.5 text-sm text-foreground hover:bg-accent"
            }
          >
            {tabLabels[key]}
          </button>
        ))}
      </nav>

      {tab === "summary" ? (
        <FairForm
          fair={fair}
          assignees={assignees}
          readOnly={closed || !can(auth, "fairs.update")}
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

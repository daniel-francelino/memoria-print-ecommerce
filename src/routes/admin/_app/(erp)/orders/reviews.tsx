import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { MessageSquareText } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { ReviewModerationList } from "@/components/erp/orders/review-moderation-list";
import { Button } from "@/components/shared/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useListState } from "@/hooks/shared/use-list-state";
import { reviewTabs, type ReviewTab } from "@/lib/erp/orders/reviews-types";
import { listReviewsForModeration } from "@/lib/erp/orders/reviews.functions";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { QueryKey } from "@/lib/shared/query-keys";
import { ReviewStatus } from "@/lib/shared/reviews/types";

export const Route = createFileRoute("/admin/_app/(erp)/orders/reviews")({
  head: adminHead("Avaliações"),
  beforeLoad: ({ context }) => requireAction(context, Action.Orders.ModerateReviews),
  component: ReviewsPage,
});

const emptyTitles: Record<ReviewTab, string> = {
  [ReviewStatus.Pending]: "Nenhuma avaliação pendente",
  [ReviewStatus.Approved]: "Nenhuma avaliação aprovada",
  [ReviewStatus.Rejected]: "Nenhuma avaliação rejeitada",
};

function ReviewsPage() {
  const list = useListState<ReviewTab>(ReviewStatus.Pending);
  const query = useQuery({
    queryKey: [QueryKey.ProductReviews, list.status, list.page],
    queryFn: () => listReviewsForModeration({ data: { status: list.status, page: list.page } }),
    placeholderData: keepPreviousData,
  });
  const data = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Avaliações"
        description="Avaliações de produtos enviadas por clientes após a entrega. Só as aprovadas aparecem na loja."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Encomendas", to: "/admin/orders" },
          { label: "Avaliações" },
        ]}
      />

      <Tabs value={list.status} onValueChange={(value) => list.setStatus(value as ReviewTab)}>
        <TabsList className="h-auto flex-wrap justify-start">
          {reviewTabs.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {query.isLoading ? (
        <ListSkeleton rows={4} height="h-32" />
      ) : !data || !data.ok ? (
        <EmptyState
          icon={MessageSquareText}
          title="Não foi possível carregar as avaliações"
          {...(data && !data.ok ? { description: data.message } : {})}
          action={<Button onClick={() => void query.refetch()}>Tentar novamente</Button>}
        />
      ) : data.rows.length === 0 && list.page === 1 ? (
        <EmptyState icon={MessageSquareText} title={emptyTitles[list.status]} />
      ) : (
        <ReviewModerationList
          rows={data.rows}
          page={list.page}
          hasMore={data.hasMore}
          onPageChange={list.setPage}
          busy={query.isFetching}
        />
      )}
    </div>
  );
}

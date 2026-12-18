import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Star, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { Button } from "@/components/shared/ui/button";
import { reviewRejectSchema } from "@/lib/shared/reviews/schemas";
import {
  REVIEW_REJECTION_REASON_MAX,
  REVIEW_REJECTION_REASON_MIN,
} from "@/lib/shared/reviews/constants";
import { ReviewStatus } from "@/lib/shared/reviews/types";
import type { ModerationReview } from "@/lib/erp/orders/reviews-types";
import { approveReview, deleteReview, rejectReview } from "@/lib/erp/orders/reviews.functions";
import { formatDateTime } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import type { Failure } from "@/lib/shared/server-utils";

const ANONYMOUS = "Anónimo";

export function ReviewStars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${rating} de 5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          aria-hidden="true"
          className={
            value <= rating ? "size-4 fill-current text-foreground" : "size-4 text-muted-foreground"
          }
        />
      ))}
    </span>
  );
}

export function ReviewModerationList({
  rows,
  page,
  hasMore,
  onPageChange,
  busy,
}: {
  rows: ModerationReview[];
  page: number;
  hasMore: boolean;
  onPageChange: (page: number) => void;
  busy: boolean;
}) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState<ModerationReview | null>(null);
  const [deleting, setDeleting] = useState<ModerationReview | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: [QueryKey.ProductReviews] });

  async function settle(result: { ok: true } | Failure, success: string) {
    if (result.ok) {
      toast.success(success);
      await refresh();
      return null;
    }
    if (result.code === "conflict" || result.code === "not_found") await refresh();
    return result.message;
  }

  async function approve(review: ModerationReview) {
    setApprovingId(review.id);
    const result = await approveReview({ data: { id: review.id, version: review.version } });
    const message = await settle(result, "Avaliação aprovada.");
    if (message) toast.error(message);
    setApprovingId(null);
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3" aria-busy={busy}>
        {rows.map((review) => (
          <SectionCard as="li" key={review.id} padding="sm" className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{review.productName}</p>
                {review.variantLabel ? (
                  <p className="text-xs text-muted-foreground">{review.variantLabel}</p>
                ) : null}
              </div>
              <ReviewStars rating={review.rating} />
            </div>
            <p className="whitespace-pre-line break-words text-foreground">{review.body}</p>
            <p className="text-xs text-muted-foreground">
              {review.displayName ?? ANONYMOUS} · Encomenda {review.orderCode} ·{" "}
              {formatDateTime(review.createdAt)}
            </p>
            {review.status === ReviewStatus.Rejected && review.rejectionReason ? (
              <p className="text-xs text-muted-foreground">
                Motivo da rejeição: {review.rejectionReason}
              </p>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {review.status !== ReviewStatus.Approved ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={approvingId === review.id}
                  onClick={() => void approve(review)}
                >
                  <Check aria-hidden="true" />
                  Aprovar
                </Button>
              ) : null}
              {review.status !== ReviewStatus.Rejected ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRejecting(review)}
                >
                  <X aria-hidden="true" />
                  Rejeitar
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={() => setDeleting(review)}>
                <Trash2 aria-hidden="true" />
                Apagar
              </Button>
            </div>
          </SectionCard>
        ))}
      </ul>

      <nav aria-label="Paginação" className="flex items-center justify-between gap-2 text-sm">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" /> Anterior
        </Button>
        <span aria-current="page" className="text-muted-foreground">
          Página {page}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !hasMore}
          onClick={() => onPageChange(page + 1)}
        >
          Seguinte <ChevronRight aria-hidden="true" />
        </Button>
      </nav>

      <ReasonDialog
        open={rejecting !== null}
        onOpenChange={(open) => !open && setRejecting(null)}
        icon={X}
        title="Rejeitar avaliação?"
        description="A avaliação não será publicada. O motivo fica registado para a equipa."
        confirmLabel="Rejeitar"
        minLength={REVIEW_REJECTION_REASON_MIN}
        maxLength={REVIEW_REJECTION_REASON_MAX}
        onSubmit={async (reason) => {
          if (!rejecting) return false;
          const parsed = reviewRejectSchema.safeParse({
            id: rejecting.id,
            version: rejecting.version,
            reason,
          });
          if (!parsed.success) return parsed.error.issues[0]?.message ?? "Indique o motivo.";
          return settle(await rejectReview({ data: parsed.data }), "Avaliação rejeitada.");
        }}
      >
        {rejecting ? (
          <p className="break-words text-sm text-muted-foreground">{rejecting.body}</p>
        ) : null}
      </ReasonDialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Apagar avaliação?"
        description="O texto, a nota e o nome são apagados de forma definitiva. O cliente não poderá avaliar esta linha de novo."
        confirmLabel="Apagar"
        destructive
        onConfirm={async () => {
          if (!deleting) return false;
          const message = await settle(
            await deleteReview({ data: { id: deleting.id, version: deleting.version } }),
            "Avaliação apagada.",
          );
          if (message) toast.error(message);
          return message === null;
        }}
      />
    </div>
  );
}

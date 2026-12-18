import { useInfiniteQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { Language } from "@/lib/shared/language";
import { QueryKey } from "@/lib/shared/query-keys";
import { REVIEW_RATING_MAX } from "@/lib/shared/reviews/constants";
import {
  REVIEW_LIST_CACHE_SECONDS,
  formatReviewDate,
  hasMoreReviews,
  reviewAuthorName,
  type PublicReview,
} from "@/lib/site/shop/review-public";
import { getProductReviews } from "@/lib/site/shop/review-public.functions";

const STALE_MS = REVIEW_LIST_CACHE_SECONDS * 1000;
const LOCALE_BY_LANGUAGE: Record<Language, string> = { pt: "pt-PT", en: "en-GB", es: "es-ES" };
const STAR_INDEXES = Array.from({ length: REVIEW_RATING_MAX }, (_, index) => index + 1);

function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex gap-0.5">
      {STAR_INDEXES.map((index) => (
        <Star
          key={index}
          aria-hidden="true"
          className={`size-4 ${
            index <= Math.round(rating)
              ? "fill-terracota-escura text-terracota-escura"
              : "text-borda"
          }`}
        />
      ))}
    </span>
  );
}

function ReviewItem({ review, locale }: { review: PublicReview; locale: string }) {
  const texts = useShopTexts().reviewsList;
  return (
    <li className="flex flex-col gap-1 border-t border-borda pt-4">
      <Stars rating={review.rating} label={texts.starsLabel(review.rating, REVIEW_RATING_MAX)} />
      <p className="text-sm font-semibold text-tinta">
        {reviewAuthorName(review.displayName, texts.anonymous)}
        <span className="ml-2 font-normal text-tinta/70">
          {formatReviewDate(review.createdAt, locale)}
        </span>
      </p>
      <p className="whitespace-pre-line break-words text-base text-tinta">{review.body}</p>
    </li>
  );
}

export function ProductReviews({ productId }: { productId: string }) {
  const lang = useShopLanguage();
  const texts = useShopTexts().reviewsList;
  const locale = LOCALE_BY_LANGUAGE[lang];
  const query = useInfiniteQuery({
    queryKey: [QueryKey.ProductReviews, productId],
    queryFn: async ({ pageParam }) => {
      const { reviews } = await getProductReviews({ data: { productId, page: pageParam } });
      if (!reviews) throw new Error("reviews unavailable");
      return reviews;
    },
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      hasMoreReviews(pages.flatMap((page) => page.items).length, last.count)
        ? pages.length + 1
        : undefined,
    staleTime: STALE_MS,
    gcTime: STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const pages = query.data?.pages ?? [];
  const first = pages[0];
  if (!first || first.count === 0) return null;
  const items = pages.flatMap((page) => page.items);
  const countText = new Intl.NumberFormat(locale).format(first.count);
  const averageText =
    first.average === null
      ? null
      : new Intl.NumberFormat(locale, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(first.average);
  return (
    <section aria-labelledby="product-reviews-heading" className="mt-12 flex flex-col gap-4">
      <h2 id="product-reviews-heading" className="font-display text-2xl text-tinta">
        {texts.heading}
      </h2>
      {averageText !== null && first.average !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Stars rating={first.average} label={texts.averageLabel(averageText, countText)} />
          <p className="text-sm text-tinta/70" aria-hidden="true">
            {averageText} · {texts.countLabel(countText)}
          </p>
        </div>
      ) : (
        <p className="text-sm text-tinta/70">{texts.countLabel(countText)}</p>
      )}
      <ul className="flex flex-col gap-4">
        {items.map((review, index) => (
          <ReviewItem key={`${review.createdAt}-${index}`} review={review} locale={locale} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <div className="flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
            className="min-h-11 rounded-md border border-borda px-4 text-sm font-semibold text-tinta hover:bg-areia focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {query.isFetchingNextPage ? texts.loadingMore : texts.showMore}
          </button>
          {query.isFetchNextPageError ? (
            <p role="alert" className="text-sm text-terracota-escura">
              {texts.loadMoreFailed}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

import { useId, useState } from "react";
import { ReviewStarRating } from "@/components/site/shop/review-star-rating";
import { shopControlClass, shopRadioClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ReviewDraftIssue, reviewDraftIssue, type ReviewDraft } from "@/lib/site/shop/review-draft";

const SUBMIT_CLASS =
  "inline-flex min-h-11 items-center justify-center self-start rounded-full bg-terracota-escura px-6 py-3 text-sm font-semibold text-areia-clara transition-colors hover:bg-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

export type ReviewFormValues = { rating: number; body: string; anonymous: boolean };

export function ReviewForm({
  productName,
  variantLabel,
  bodyMax,
  canShowFirstName,
  busy,
  failure,
  onSubmit,
}: {
  productName: string;
  variantLabel: string | null;
  bodyMax: number;
  canShowFirstName: boolean;
  busy: boolean;
  failure: string | null;
  onSubmit: (values: ReviewFormValues) => void;
}) {
  const texts = useShopTexts().reviewForm;
  const ids = useId();
  const bodyId = `${ids}-body`;
  const hintId = `${ids}-hint`;
  const errorId = `${ids}-error`;
  const anonymousHelpId = `${ids}-anonymous`;
  const [draft, setDraft] = useState<ReviewDraft>({ rating: null, body: "" });
  const [anonymous, setAnonymous] = useState(true);
  const [issue, setIssue] = useState<ReviewDraftIssue | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const found = reviewDraftIssue(draft, bodyMax);
    setIssue(found);
    if (found !== null || draft.rating === null) return;
    onSubmit({
      rating: draft.rating,
      body: draft.body.trim(),
      anonymous: !canShowFirstName || anonymous,
    });
  };

  const error =
    issue === ReviewDraftIssue.Rating
      ? texts.ratingRequired
      : issue === ReviewDraftIssue.Body
        ? texts.bodyRequired
        : failure;

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5" aria-busy={busy}>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl text-tinta">{texts.heading}</h1>
        <p className="text-tinta-suave">{texts.lead}</p>
      </div>
      <p className="text-sm text-tinta">
        <span className="text-tinta-suave">{texts.productLabel}: </span>
        <span className="font-semibold">{productName}</span>
        {variantLabel ? <span className="text-tinta-suave"> · {variantLabel}</span> : null}
      </p>
      <ReviewStarRating
        legend={texts.ratingLegend}
        label={texts.starsLabel}
        value={draft.rating}
        onChange={(rating) => setDraft((current) => ({ ...current, rating }))}
        disabled={busy}
        invalid={issue === ReviewDraftIssue.Rating}
        describedBy={issue === ReviewDraftIssue.Rating ? errorId : undefined}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={bodyId} className="text-sm font-semibold text-tinta">
          {texts.bodyLabel}
        </label>
        <textarea
          id={bodyId}
          value={draft.body}
          maxLength={bodyMax}
          rows={6}
          disabled={busy}
          aria-invalid={issue === ReviewDraftIssue.Body || undefined}
          aria-describedby={issue === ReviewDraftIssue.Body ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
          className={`${shopControlClass} h-auto py-2`}
        />
        <p id={hintId} className="text-xs text-tinta-suave">
          {texts.bodyHint(bodyMax)}
        </p>
      </div>
      {canShowFirstName ? (
        <div className="flex flex-col gap-1">
          <label className="inline-flex min-h-11 items-center gap-3 text-sm text-tinta">
            <input
              type="checkbox"
              checked={anonymous}
              disabled={busy}
              aria-describedby={anonymousHelpId}
              onChange={(event) => setAnonymous(event.target.checked)}
              className={shopRadioClass}
            />
            {texts.anonymousLabel}
          </label>
          <p id={anonymousHelpId} className="text-xs text-tinta-suave">
            {texts.anonymousHelp}
          </p>
        </div>
      ) : (
        <p className="text-sm text-tinta-suave">{texts.anonymousOnly}</p>
      )}
      <p id={errorId} role="alert" className="min-h-0 text-sm text-terracota-escura empty:hidden">
        {error}
      </p>
      <button type="submit" disabled={busy} className={SUBMIT_CLASS}>
        {busy ? texts.submitting : texts.submit}
      </button>
    </form>
  );
}

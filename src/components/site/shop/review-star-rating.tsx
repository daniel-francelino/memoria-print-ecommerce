import { Star } from "lucide-react";
import { useId } from "react";
import { REVIEW_RATING_VALUES } from "@/lib/site/shop/review-draft";
import { REVIEW_RATING_MAX } from "@/lib/shared/reviews/constants";

export function ReviewStarRating({
  legend,
  label,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  legend: string;
  label: (rating: number, max: number) => string;
  value: number | null;
  onChange: (rating: number) => void;
  disabled: boolean;
  invalid: boolean;
  describedBy: string | undefined;
}) {
  const name = useId();
  const legendId = `${name}-legend`;
  return (
    <div className="flex flex-col gap-2">
      <p id={legendId} className="mb-1 text-sm font-semibold text-tinta">
        {legend}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={legendId}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="flex gap-1"
      >
        {REVIEW_RATING_VALUES.map((rating) => (
          <label
            key={rating}
            className="relative inline-flex size-11 cursor-pointer items-center justify-center rounded-md has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
          >
            <input
              type="radio"
              name={name}
              value={rating}
              checked={value === rating}
              disabled={disabled}
              onChange={() => onChange(rating)}
              aria-label={label(rating, REVIEW_RATING_MAX)}
              className="peer sr-only"
            />
            <Star
              aria-hidden="true"
              className={`size-8 transition-colors ${
                value !== null && rating <= value
                  ? "fill-terracota-escura text-terracota-escura"
                  : "text-borda"
              }`}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

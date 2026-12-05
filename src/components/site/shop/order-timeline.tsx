import { Check } from "lucide-react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { TRACKING_STATUS_KEYS } from "@/lib/site/shop/shop-texts";

type TimelineStatus = (typeof TRACKING_STATUS_KEYS)[number];

const CANCELLED: TimelineStatus = "cancelled";
const CONFIRMED: TimelineStatus = "confirmed";

const isTimelineStatus = (value: string): value is TimelineStatus =>
  (TRACKING_STATUS_KEYS as readonly string[]).includes(value);

export function OrderTimeline({ status }: { status: string }) {
  const texts = useShopTexts();
  if (!isTimelineStatus(status)) return null;
  const steps: TimelineStatus[] =
    status === CANCELLED || status === CONFIRMED ? [status] : [CONFIRMED, status];
  const currentIndex = steps.length - 1;
  return (
    <ol aria-label={texts.timeline.label} className="flex flex-col gap-3">
      {steps.map((step, index) => {
        const current = index === currentIndex;
        const done = index < currentIndex;
        return (
          <li
            key={step}
            aria-current={current ? "step" : undefined}
            className="flex items-center gap-3"
          >
            <span
              aria-hidden
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-areia-clara",
                done && "border-cacto bg-cacto",
                current && "border-terracota-escura bg-terracota-escura",
                !done && !current && "border-borda bg-areia-clara",
              )}
            >
              {done ? <Check className="size-4" /> : null}
            </span>
            <span className={cn("text-tinta", current ? "font-semibold" : "text-tinta-suave")}>
              {texts.track.statuses[step]}
              {done ? <span className="sr-only"> ({texts.timeline.done})</span> : null}
              {current ? <span className="sr-only"> ({texts.timeline.current})</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

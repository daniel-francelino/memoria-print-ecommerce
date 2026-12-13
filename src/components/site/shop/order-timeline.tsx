import { Check } from "lucide-react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { TRACKING_STATUS_KEYS, type ShopTexts } from "@/lib/site/shop/shop-texts";
import { isOrderStage, type OrderStageKey } from "@/lib/site/shop/tracking-status";

type TimelineStatus = (typeof TRACKING_STATUS_KEYS)[number];

const CANCELLED: TimelineStatus = "cancelled";
const CONFIRMED: TimelineStatus = "confirmed";
const PAYMENT = "payment";
const OrderStage = { Cancelled: "cancelled", Issue: "issue" } as const;
const FLOW: readonly OrderStageKey[] = [
  "awaiting_production",
  "in_production",
  "printed",
  "shipped",
  "delivered",
];

type Step = { key: string; label: string };

const isTimelineStatus = (value: string): value is TimelineStatus =>
  (TRACKING_STATUS_KEYS as readonly string[]).includes(value);

const stageSteps = (stage: OrderStageKey, labels: ShopTexts["track"]) => {
  const payment: Step = { key: PAYMENT, label: labels.paymentConfirmed };
  if (stage === OrderStage.Cancelled) {
    return { steps: [{ key: stage, label: labels.stages[stage] }], currentIndex: 0 };
  }
  if (stage === OrderStage.Issue) {
    return { steps: [payment, { key: stage, label: labels.stages[stage] }], currentIndex: 1 };
  }
  return {
    steps: [payment, ...FLOW.map((key) => ({ key, label: labels.stages[key] }))],
    currentIndex: FLOW.indexOf(stage) + 1,
  };
};

const statusSteps = (status: TimelineStatus, labels: ShopTexts["track"]) => {
  const keys: TimelineStatus[] =
    status === CANCELLED || status === CONFIRMED ? [status] : [CONFIRMED, status];
  return {
    steps: keys.map((key) => ({ key, label: labels.statuses[key] })),
    currentIndex: keys.length - 1,
  };
};

const timelineOf = (status: string, stage: string | undefined, labels: ShopTexts["track"]) => {
  if (isOrderStage(stage)) return stageSteps(stage, labels);
  if (isTimelineStatus(status)) return statusSteps(status, labels);
  return null;
};

export function OrderTimeline({ status, stage }: { status: string; stage?: string | undefined }) {
  const texts = useShopTexts();
  const timeline = timelineOf(status, stage, texts.track);
  if (!timeline) return null;
  const { steps, currentIndex } = timeline;
  return (
    <ol aria-label={texts.timeline.label} className="flex flex-col gap-3">
      {steps.map((step, index) => {
        const current = index === currentIndex;
        const done = index < currentIndex;
        return (
          <li
            key={step.key}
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
              {step.label}
              {done ? <span className="sr-only"> ({texts.timeline.done})</span> : null}
              {current ? <span className="sr-only"> ({texts.timeline.current})</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

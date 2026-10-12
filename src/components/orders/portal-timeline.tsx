import {
  Check,
  ClipboardCheck,
  Eye,
  MessageSquareText,
  Package,
  PackageCheck,
  Palette,
  Printer,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { PortalStep, portalPhases, type PortalPhaseKey } from "@/lib/orders/portal-types";

/** Icon of each phase of the progress line, so the steps can be told apart at a glance. */
const phaseIcons = (pickup: boolean): Record<PortalPhaseKey, LucideIcon> => ({
  received: ClipboardCheck,
  creating: Palette,
  producing: Printer,
  delivering: pickup ? Store : Truck,
  delivered: PackageCheck,
});

/** Icon of the step an item is in. */
export const stepIcon = (step: PortalStep, pickup: boolean): LucideIcon => {
  switch (step) {
    case PortalStep.Received:
      return ClipboardCheck;
    case PortalStep.Briefing:
      return MessageSquareText;
    case PortalStep.Creation:
      return Palette;
    case PortalStep.Approval:
      return Eye;
    case PortalStep.Production:
      return Printer;
    case PortalStep.Preparation:
      return Package;
    case PortalStep.Delivering:
      return pickup ? Store : Truck;
    case PortalStep.Delivered:
      return PackageCheck;
  }
};

/**
 * Where the order is, in five steps with an icon each: finished ones filled and ticked, the current
 * one highlighted, the next ones faded. Horizontal on wide screens, vertical on the phone.
 */
export function PortalTimeline({ phase, pickup }: { phase: number; pickup: boolean }) {
  const icons = phaseIcons(pickup);

  return (
    <ol className="flex flex-col sm:flex-row" aria-label="Andamento do pedido">
      {portalPhases.map((item, index) => {
        const done = index < phase || (index === phase && item.key === "delivered");
        const current = index === phase && !done;
        const last = index === portalPhases.length - 1;
        const Icon = icons[item.key];
        const label = item.key === "delivering" && pickup ? "Pronto para retirar" : item.label;

        return (
          <li
            key={item.key}
            aria-current={current ? "step" : undefined}
            className={cn(
              "relative flex flex-1 gap-3 sm:flex-col sm:gap-2",
              !last && "pb-5 sm:pb-0",
            )}
          >
            {/* The line to the next step: down on the phone, across on wide screens. */}
            {last ? null : (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute left-[17px] top-9 -bottom-0 w-0.5 sm:left-11 sm:right-2 sm:top-[17px] sm:h-0.5 sm:w-auto",
                  done ? "bg-primary" : "bg-border",
                )}
              />
            )}

            <span
              className={cn(
                "relative flex size-9 shrink-0 items-center justify-center rounded-full border-2",
                done && "border-primary bg-primary text-primary-foreground",
                current && "border-primary bg-card text-primary ring-4 ring-primary/15",
                !done && !current && "border-border bg-background text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {done ? (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full bg-cacto text-white ring-2 ring-card"
                >
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ) : null}
            </span>

            <span className="flex min-w-0 flex-col pt-1 sm:pt-0">
              <span
                className={cn(
                  "text-sm",
                  done || current ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {label}
              </span>
              <span className={cn("text-xs", current ? "text-primary" : "text-muted-foreground")}>
                {done ? "Concluído" : current ? "Em andamento" : "Em breve"}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

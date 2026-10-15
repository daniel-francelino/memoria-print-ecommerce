import {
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

import { PortalStep } from "@/lib/erp/orders/portal-types";

/** Icon of the step an item is in, so the steps can be told apart at a glance. */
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

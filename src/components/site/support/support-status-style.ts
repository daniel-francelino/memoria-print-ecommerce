import { CircleCheck, CircleOff, Clock, Hourglass, type LucideIcon } from "lucide-react";
import type { StatusTone } from "@/components/shared/admin/status-badge";
import { SupportStatus } from "@/lib/site/support/support-types";

export const supportStatusStyle: Record<SupportStatus, { icon: LucideIcon; tone: StatusTone }> = {
  [SupportStatus.Open]: { icon: Clock, tone: "warning" },
  [SupportStatus.Answered]: { icon: CircleCheck, tone: "success" },
  [SupportStatus.WaitingCustomer]: { icon: Hourglass, tone: "info" },
  [SupportStatus.Closed]: { icon: CircleOff, tone: "neutral" },
};

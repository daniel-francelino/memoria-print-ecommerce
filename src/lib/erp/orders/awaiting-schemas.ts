import { z } from "zod";
import {
  AWAITING_REASON_MAX,
  AWAITING_REASON_MIN,
  AwaitingTab,
} from "@/lib/erp/orders/awaiting-types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

export const listAwaitingSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.nativeEnum(AwaitingTab),
});

export const resolveAwaitingSchema = z.object({
  checkoutId: z.string().uuid(),
  reason: z.string().trim().min(AWAITING_REASON_MIN).max(AWAITING_REASON_MAX),
});

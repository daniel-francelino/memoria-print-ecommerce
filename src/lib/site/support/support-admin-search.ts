import {
  SUPPORT_ADMIN_QUERY_MAX,
  SupportAdminAssigned,
  SupportAdminOrder,
} from "./support-admin-types";
import { SupportCategory, SupportStatus } from "./support-types";

export type SupportInboxSearch = {
  status?: SupportStatus | undefined;
  category?: SupportCategory | undefined;
  assigned?: SupportAdminAssigned | undefined;
  order?: SupportAdminOrder | undefined;
  q?: string | undefined;
  page?: number | undefined;
};

const oneOf = <T extends string>(values: readonly T[], raw: unknown): T | undefined =>
  typeof raw === "string" ? values.find((value) => value === raw) : undefined;

export const parseSupportInboxSearch = (raw: Record<string, unknown>): SupportInboxSearch => {
  const status = oneOf(Object.values(SupportStatus), raw["status"]);
  const category = oneOf(Object.values(SupportCategory), raw["category"]);
  const assigned = oneOf(Object.values(SupportAdminAssigned), raw["assigned"]);
  const order = oneOf(Object.values(SupportAdminOrder), raw["order"]);
  const query =
    typeof raw["q"] === "string" ? raw["q"].trim().slice(0, SUPPORT_ADMIN_QUERY_MAX) : "";
  const page = Number(raw["page"]);
  return {
    ...(status ? { status } : {}),
    ...(category ? { category } : {}),
    ...(assigned && assigned !== SupportAdminAssigned.Any ? { assigned } : {}),
    ...(order && order !== SupportAdminOrder.Priority ? { order } : {}),
    ...(query ? { q: query } : {}),
    ...(Number.isInteger(page) && page > 1 ? { page } : {}),
  };
};

export const parseSupportTicketNumber = (raw: string): number | null => {
  if (!/^[1-9]\d{0,14}$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
};

export const isSupportReplyAllowed = (status: SupportStatus): boolean =>
  status !== SupportStatus.Closed;

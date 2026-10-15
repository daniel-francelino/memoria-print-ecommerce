import type { AuthState } from "./types";
import { AccountStatus } from "@/lib/shared/auth/types";

/** Only accepts internal backoffice paths, to avoid open redirects. */
export const safeRedirect = (target: string | undefined, fallback = "/admin") => {
  if (!target || !target.startsWith("/admin") || target.startsWith("//")) return fallback;
  return target;
};

/** Where someone without full access should go; `null` when the account is approved. */
export const blockedDestination = (auth: AuthState) => {
  if (!auth.user) return "/admin/login" as const;
  const status = auth.profile?.status ?? "pending";
  if (status === AccountStatus.Approved && auth.profile?.role) return null;
  if (status === AccountStatus.Rejected || status === AccountStatus.Suspended)
    return "/admin/access-denied" as const;
  return "/admin/pending" as const;
};

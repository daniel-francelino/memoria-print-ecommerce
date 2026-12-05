import type { AuthState } from "./types";
import { AccountStatus } from "@/lib/shared/auth/types";

export const safeRedirect = (target: string | undefined, fallback = "/admin") => {
  if (!target || !target.startsWith("/admin") || target.startsWith("//")) return fallback;
  return target;
};

export const blockedDestination = (auth: AuthState) => {
  if (!auth.user) return "/admin/login" as const;
  const status = auth.profile?.status ?? "pending";
  if (status === AccountStatus.Approved && auth.profile?.role) return null;
  if (status === AccountStatus.Rejected || status === AccountStatus.Suspended)
    return "/admin/access-denied" as const;
  return "/admin/pending" as const;
};

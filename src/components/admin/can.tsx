import type { ReactNode } from "react";

import { can, type ActionKey } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";

/** Renders its children only when the current user holds the action. */
export function Can({
  action,
  fallback = null,
  children,
}: {
  action: ActionKey;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const auth = useAuth();
  return <>{can(auth, action) ? children : fallback}</>;
}

import type { ReactNode } from "react";
import { can, type ActionKey } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";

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

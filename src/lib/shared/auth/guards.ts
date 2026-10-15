import { redirect } from "@tanstack/react-router";

import { can, type ActionKey } from "./actions";
import type { AuthState } from "./types";

/** Route guard for `beforeLoad`: shows the "no access" page if the action is missing. */
export const requireAction = (context: { auth: AuthState }, action: ActionKey) => {
  if (!can(context.auth, action)) throw redirect({ to: "/admin/forbidden" });
};

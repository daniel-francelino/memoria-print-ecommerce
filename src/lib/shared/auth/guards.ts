import { redirect } from "@tanstack/react-router";
import { can, type ActionKey } from "./actions";
import type { AuthState } from "./types";

export const requireAction = (context: { auth: AuthState }, action: ActionKey) => {
  if (!can(context.auth, action)) throw redirect({ to: "/admin/forbidden" });
};

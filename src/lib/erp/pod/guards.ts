import type { ActionKey } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";

export async function requireAllActions(actions: readonly [ActionKey, ...ActionKey[]]) {
  let caller = null;
  for (const action of actions) {
    const current = await requireActionServer(action);
    if (!current) return null;
    caller ??= current;
  }
  return caller;
}

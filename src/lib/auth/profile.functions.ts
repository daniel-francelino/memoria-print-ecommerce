import { createServerFn } from "@tanstack/react-start";

import { profileNameSchema } from "./schemas";
import { requireApprovedServer } from "./server-guards";

/** Updates the caller's own display name (validated here, enforced again by the database). */
export const updateOwnName = createServerFn({ method: "POST" })
  .validator(profileNameSchema)
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; message: string }> => {
    const caller = await requireApprovedServer();
    if (!caller) return { ok: false, message: "Sem permissões para esta ação." };

    const { data: updated, error } = await caller.supabase
      .from("profiles")
      .update({ name: data.name })
      .eq("id", caller.userId)
      .select("id");

    if (error || !updated?.length)
      return { ok: false, message: "Não foi possível guardar o nome." };
    return { ok: true };
  });

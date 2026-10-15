import { createServerFn } from "@tanstack/react-start";
import { denied, invalid } from "@/lib/shared/server-utils";
import { profileNameSchema } from "./schemas";
import { requireApprovedServer } from "./server-guards";

export const updateOwnName = createServerFn({ method: "POST" })
  .validator(profileNameSchema)
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; message: string }> => {
    const caller = await requireApprovedServer();
    if (!caller) return denied;

    const { data: updated, error } = await caller.supabase
      .from("profiles")
      .update({ name: data.name })
      .eq("id", caller.userId)
      .select("id");

    if (error || !updated?.length) return invalid("Não foi possível salvar o nome.");
    return { ok: true };
  });

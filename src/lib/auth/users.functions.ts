import { createServerFn } from "@tanstack/react-start";

import { getSupabaseServerClient } from "@/lib/supabase/server";

import { setAccessSchema } from "./schemas";
import type { ProfileRow } from "./types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

/**
 * Confirms on the server that the caller is an approved admin. Real protection lives
 * in RLS and the database triggers; this only gives clearer error messages.
 */
const requireAdmin = async () => {
  const supabase = getSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("status, role")
    .eq("id", user.id)
    .maybeSingle();

  if (data?.status !== "approved" || data.role !== "admin") return null;
  return { supabase, userId: user.id };
};

// The database triggers raise error codes; the UI text is Portuguese.
const accessErrorMessage = (code: string) => {
  if (code.includes("cannot_change_own_access")) {
    return "Não pode alterar o seu próprio estado ou perfil.";
  }
  if (code.includes("last_admin_required"))
    return "Tem de existir pelo menos um administrador ativo.";
  return "Não foi possível guardar a alteração.";
};

export const listProfiles = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ rows: ProfileRow[] }>> => {
    const admin = await requireAdmin();
    if (!admin) return { ok: false, message: "Sem permissões para ver utilizadores." };

    const { data, error } = await admin.supabase
      .from("profiles")
      .select("id, name, email, status, role, created_at, decision_note")
      .order("created_at", { ascending: false });

    if (error) return { ok: false, message: "Não foi possível carregar os utilizadores." };
    return { ok: true, rows: data as ProfileRow[] };
  },
);

export const getPendingCount = createServerFn({ method: "GET" }).handler(
  async (): Promise<number> => {
    const admin = await requireAdmin();
    if (!admin) return 0;

    const { count } = await admin.supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");

    return count ?? 0;
  },
);

/** Approve (with role), reject or suspend; also changes the role of someone already approved. */
export const setAccess = createServerFn({ method: "POST" })
  .validator(setAccessSchema)
  .handler(async ({ data }): Promise<Result> => {
    const admin = await requireAdmin();
    if (!admin) return { ok: false, message: "Sem permissões para esta ação." };

    const changes: { status: string; decision_note: string | null; role?: string } = {
      status: data.status,
      decision_note: data.note || null,
    };
    if (data.status === "approved" && data.role) changes.role = data.role;

    const { data: updated, error } = await admin.supabase
      .from("profiles")
      .update(changes)
      .eq("id", data.id)
      .select("id");

    if (error) return { ok: false, message: accessErrorMessage(error.message) };
    if (!updated?.length) return { ok: false, message: "Utilizador não encontrado." };
    return { ok: true };
  });

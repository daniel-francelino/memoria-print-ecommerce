import { createServerFn } from "@tanstack/react-start";

import { dbErrorMessage } from "./errors";
import { toUserRole } from "./mappers";
import { listProfilesSchema, setAccessSchema } from "./schemas";
import { requireActionServer } from "./server-guards";
import type { AccountStatus, ProfileRow, RoleSummary } from "./types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

export type ProfilesPage = {
  rows: ProfileRow[];
  /** Total matching the search and status filter (for the pagination). */
  total: number;
  /** Totals per status tab, ignoring the search box. */
  counts: { pending: number; approved: number; other: number };
};

/** Characters with a meaning in PostgREST filters and LIKE patterns are dropped from searches. */
const cleanSearch = (search: string) => search.replace(/[,()%*\\_]/g, " ").trim();

/** Server-side pagination, search and status filter over every profile. */
export const listProfiles = createServerFn({ method: "GET" })
  .validator(listProfilesSchema)
  .handler(async ({ data }): Promise<Result<ProfilesPage>> => {
    const caller = await requireActionServer("users.view");
    if (!caller) return { ok: false, message: "Sem permissões para ver utilizadores." };

    const from = (data.page - 1) * data.pageSize;
    let query = caller.supabase
      .from("profiles")
      .select(
        "id, name, username, email, status, created_at, decision_note, roles(id, key, name, is_system)",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + data.pageSize - 1);

    if (data.status === "pending" || data.status === "approved") {
      query = query.eq("status", data.status);
    } else if (data.status === "other") {
      query = query.in("status", ["rejected", "suspended"]);
    }

    const search = cleanSearch(data.search ?? "");
    if (search) {
      query = query.or(
        `name.ilike.%${search}%,username.ilike.%${search}%,email.ilike.%${search}%`,
      );
    }

    const countOf = (statuses: string[]) =>
      caller.supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .in("status", statuses);

    const [list, pending, approved, other] = await Promise.all([
      query,
      countOf(["pending"]),
      countOf(["approved"]),
      countOf(["rejected", "suspended"]),
    ]);

    if (list.error) return { ok: false, message: "Não foi possível carregar os utilizadores." };

    const rows: ProfileRow[] = list.data.map((row) => ({
      id: row.id as string,
      name: row.name as string,
      username: row.username as string,
      email: row.email as string,
      status: row.status as AccountStatus,
      created_at: row.created_at as string,
      decision_note: row.decision_note as string | null,
      role: toUserRole(row.roles),
    }));

    return {
      ok: true,
      rows,
      total: list.count ?? 0,
      counts: {
        pending: pending.count ?? 0,
        approved: approved.count ?? 0,
        other: other.count ?? 0,
      },
    };
  });

export const getPendingCount = createServerFn({ method: "GET" }).handler(
  async (): Promise<number> => {
    const caller = await requireActionServer("users.approve");
    if (!caller) return 0;

    const { count } = await caller.supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");

    return count ?? 0;
  },
);

/** Roles the caller may hand out: every role for admins, only non-system roles for the rest. */
export const listAssignableRoles = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ roles: RoleSummary[] }>> => {
    const caller = await requireActionServer(["users.approve", "users.manage"]);
    if (!caller) return { ok: false, message: "Sem permissões para esta ação." };

    const { data: isAdmin } = await caller.supabase.rpc("is_admin");
    const { data, error } = await caller.supabase
      .from("roles")
      .select("id, key, name, description, is_system")
      .order("is_system", { ascending: false })
      .order("name");

    if (error) return { ok: false, message: "Não foi possível carregar os perfis." };

    const roles = data
      .filter((role) => isAdmin === true || !role.is_system)
      .map((role) => ({
        id: role.id as string,
        key: role.key as string,
        name: role.name as string,
        description: role.description as string | null,
        isSystem: role.is_system as boolean,
      }));
    return { ok: true, roles };
  },
);

/** Approve (with role), reject or suspend; also changes the role of someone already approved. */
export const setAccess = createServerFn({ method: "POST" })
  .validator(setAccessSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["users.approve", "users.manage"]);
    if (!caller) return { ok: false, message: "Sem permissões para esta ação." };

    const changes: { status: string; decision_note: string | null; role_id?: string } = {
      status: data.status,
      decision_note: data.note || null,
    };
    if (data.status === "approved" && data.roleId) changes.role_id = data.roleId;

    const { data: updated, error } = await caller.supabase
      .from("profiles")
      .update(changes)
      .eq("id", data.id)
      .select("id");

    if (error) return { ok: false, message: dbErrorMessage(error.message) };
    if (!updated?.length) return { ok: false, message: "Utilizador não encontrado." };
    return { ok: true };
  });

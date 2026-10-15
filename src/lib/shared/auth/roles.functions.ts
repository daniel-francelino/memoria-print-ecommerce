import { createServerFn } from "@tanstack/react-start";

import { dbErrorMessage } from "./errors";
import { invalid, notFound, type Result } from "@/lib/shared/server-utils";
import { deleteRoleSchema, saveRoleSchema } from "./schemas";
import { requireActionServer } from "./server-guards";
import type { ActionInfo, RoleDetail } from "./types";

export const listRoles = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ roles: RoleDetail[]; catalog: ActionInfo[] }>> => {
    const caller = await requireActionServer("roles.manage");
    if (!caller) return invalid("Sem permissões para gerenciar perfis.");

    const [roles, roleActions, actions, profiles] = await Promise.all([
      caller.supabase
        .from("roles")
        .select("id, key, name, description, is_system")
        .order("is_system", { ascending: false })
        .order("name"),
      caller.supabase.from("role_actions").select("role_id, action_key"),
      caller.supabase.from("actions").select("key, module, description, admin_only, requires"),
      caller.supabase.from("profiles").select("role_id").not("role_id", "is", null),
    ]);

    if (roles.error || roleActions.error || actions.error || profiles.error) {
      return invalid("Não foi possível carregar os perfis.");
    }

    const actionsByRole = new Map<string, string[]>();
    for (const row of roleActions.data) {
      const list = actionsByRole.get(row.role_id) ?? [];
      list.push(row.action_key);
      actionsByRole.set(row.role_id, list);
    }

    const usersByRole = new Map<string, number>();
    for (const row of profiles.data) {
      usersByRole.set(row.role_id as string, (usersByRole.get(row.role_id as string) ?? 0) + 1);
    }

    return {
      ok: true,
      roles: roles.data.map((role) => ({
        id: role.id,
        key: role.key,
        name: role.name,
        description: role.description,
        isSystem: role.is_system,
        actions: actionsByRole.get(role.id) ?? [],
        userCount: usersByRole.get(role.id) ?? 0,
      })),
      catalog: actions.data.map((action) => ({
        key: action.key,
        module: action.module,
        description: action.description,
        adminOnly: action.admin_only,
        requires: action.requires,
      })),
    };
  },
);

/** Creates (no id) or updates a role together with its actions, in one transaction. */
export const saveRole = createServerFn({ method: "POST" })
  .validator(saveRoleSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("roles.manage");
    if (!caller) return invalid("Sem permissões para gerenciar perfis.");

    const { data: id, error } = await caller.supabase.rpc("save_role", {
      p_id: data.id ?? null,
      p_name: data.name,
      p_description: data.description ?? null,
      p_actions: data.actions,
    });

    if (error) return invalid(dbErrorMessage(error.message));
    return { ok: true, id: id };
  });

export const deleteRole = createServerFn({ method: "POST" })
  .validator(deleteRoleSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("roles.manage");
    if (!caller) return invalid("Sem permissões para gerenciar perfis.");

    const { data: deleted, error } = await caller.supabase
      .from("roles")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return invalid(dbErrorMessage(error.message));
    if (!deleted?.length) return notFound("Perfil não encontrado.");
    return { ok: true };
  });

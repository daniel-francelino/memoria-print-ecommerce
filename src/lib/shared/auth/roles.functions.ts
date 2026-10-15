import { createServerFn } from "@tanstack/react-start";

import { dbErrorMessage } from "./errors";
import { deleteRoleSchema, saveRoleSchema } from "./schemas";
import { requireActionServer } from "./server-guards";
import type { ActionInfo, RoleDetail } from "./types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

export const listRoles = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ roles: RoleDetail[]; catalog: ActionInfo[] }>> => {
    const caller = await requireActionServer("roles.manage");
    if (!caller) return { ok: false, message: "Sem permissões para gerenciar perfis." };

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
      return { ok: false, message: "Não foi possível carregar os perfis." };
    }

    const actionsByRole = new Map<string, string[]>();
    for (const row of roleActions.data) {
      const list = actionsByRole.get(row.role_id as string) ?? [];
      list.push(row.action_key as string);
      actionsByRole.set(row.role_id as string, list);
    }

    const usersByRole = new Map<string, number>();
    for (const row of profiles.data) {
      usersByRole.set(row.role_id as string, (usersByRole.get(row.role_id as string) ?? 0) + 1);
    }

    return {
      ok: true,
      roles: roles.data.map((role) => ({
        id: role.id as string,
        key: role.key as string,
        name: role.name as string,
        description: role.description as string | null,
        isSystem: role.is_system as boolean,
        actions: actionsByRole.get(role.id as string) ?? [],
        userCount: usersByRole.get(role.id as string) ?? 0,
      })),
      catalog: actions.data.map((action) => ({
        key: action.key as string,
        module: action.module as string,
        description: action.description as string,
        adminOnly: action.admin_only as boolean,
        requires: action.requires as string[],
      })),
    };
  },
);

/** Creates (no id) or updates a role together with its actions, in one transaction. */
export const saveRole = createServerFn({ method: "POST" })
  .validator(saveRoleSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("roles.manage");
    if (!caller) return { ok: false, message: "Sem permissões para gerenciar perfis." };

    const { data: id, error } = await caller.supabase.rpc("save_role", {
      p_id: data.id ?? null,
      p_name: data.name,
      p_description: data.description ?? null,
      p_actions: data.actions,
    });

    if (error) return { ok: false, message: dbErrorMessage(error.message) };
    return { ok: true, id: id as string };
  });

export const deleteRole = createServerFn({ method: "POST" })
  .validator(deleteRoleSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("roles.manage");
    if (!caller) return { ok: false, message: "Sem permissões para gerenciar perfis." };

    const { data: deleted, error } = await caller.supabase
      .from("roles")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return { ok: false, message: dbErrorMessage(error.message) };
    if (!deleted?.length) return { ok: false, message: "Perfil não encontrado." };
    return { ok: true };
  });

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";

const sql = readFileSync("supabase/migrations/20270202001800_support_admin.sql", "utf8").replace(
  /^--.*$/gm,
  "",
);
const customerSql = readFileSync("supabase/migrations/20270202001700_support_tickets.sql", "utf8");

const functionBody = (name: string) => {
  const start = sql.indexOf(`create function public.${name}(`);
  expect(start).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf("end $$;", start));
};

const ADMIN_FUNCTIONS: Record<string, { action: string; signature: string }> = {
  support_admin_list: {
    action: Action.Support.View,
    signature: "text, text, text, text, int, int, text",
  },
  support_admin_counts: { action: Action.Support.View, signature: "" },
  support_admin_get: { action: Action.Support.View, signature: "bigint" },
  support_admin_attachment_get: { action: Action.Support.View, signature: "uuid" },
  support_admin_reply: {
    action: Action.Support.Reply,
    signature: "bigint, text, boolean, jsonb, int",
  },
  support_admin_note_add: { action: Action.Support.Reply, signature: "bigint, text" },
  support_admin_assign: { action: Action.Support.Reply, signature: "bigint, uuid" },
  support_admin_set_status: { action: Action.Support.Close, signature: "bigint, text, int" },
  support_admin_close: { action: Action.Support.Close, signature: "bigint, int" },
  support_admin_reopen: { action: Action.Support.Close, signature: "bigint, int" },
  support_admin_unattached_paths: { action: Action.Support.Reply, signature: "text[]" },
};

const PATH_AWARE = new Set(["support_admin_attachment_get", "support_admin_unattached_paths"]);

describe("support admin migration", () => {
  it.each(Object.entries(ADMIN_FUNCTIONS))("%s checks has_action first", (name, { action }) => {
    const body = functionBody(name);
    expect(body).toContain("security definer set search_path = public, pg_temp");
    const begin = body.indexOf("begin");
    expect(body.slice(begin + 5).trimStart()).toMatch(
      new RegExp(
        `^if not public\\.has_action\\('${action.replace(".", "\\.")}'\\) then\\s+raise exception 'forbidden';`,
      ),
    );
  });

  it("validates staff reply paths through the shared prefix and uuid check", () => {
    expect(functionBody("support_admin_reply")).toContain(
      "public.support_attachments_valid(p_attachments)",
    );
    expect(customerSql).toContain("^support/[0-9a-f]{8}-");
  });

  it.each(Object.entries(ADMIN_FUNCTIONS))(
    "%s is revoked from public and anon and granted to authenticated only",
    (name, { signature }) => {
      expect(sql).toContain(
        `revoke all on function public.${name}(${signature}) from public, anon, service_role;`,
      );
      expect(sql).toContain(
        `grant execute on function public.${name}(${signature}) to authenticated;`,
      );
      expect(sql).not.toMatch(
        new RegExp(
          `grant execute on function public\\.${name}\\([^)]*\\) to [^;]*(anon|public|service_role)`,
        ),
      );
    },
  );

  it("unattached_paths only returns paths absent from the attachment table", () => {
    const body = functionBody("support_admin_unattached_paths");
    expect(body).toContain("not exists (select 1 from public.support_ticket_attachments a");
    expect(body).toContain("a.storage_path = x.path");
  });

  it("keeps the helper internal", () => {
    expect(sql).toContain(
      "revoke all on function public.support_profile_can_view(uuid) from public, anon, authenticated, service_role;",
    );
    expect(sql).not.toMatch(/grant execute on function public\.support_profile_can_view/);
  });

  it("takes the actor from auth.uid() and never from a parameter", () => {
    for (const name of Object.keys(ADMIN_FUNCTIONS)) {
      expect(functionBody(name)).not.toMatch(/p_actor|p_user_id|p_author/);
    }
    expect(functionBody("support_admin_reply")).toContain("auth.uid()");
    expect(functionBody("support_admin_note_add")).toContain("auth.uid()");
  });

  it("creates no table, policy or table grant", () => {
    expect(sql).not.toMatch(/create table|create policy|grant [^;]*on table/i);
  });

  it("reply calls support_notify_reply in the same function with the message id", () => {
    const body = functionBody("support_admin_reply");
    expect(body).toContain("perform public.support_notify_reply(v_message);");
    expect(body).toContain("raise exception 'version_conflict'");
    expect(body).toContain("t.version <> p_version");
    expect(body).toContain("'waiting_customer'");
    expect(body).toContain("'answered'");
    expect(body).toContain("for update");
  });

  it("keeps status and closed_at consistent in every status write", () => {
    const body = functionBody("support_admin_set_status");
    expect(body).toContain("closed_at = case when p_status = 'closed' then now() else null end");
    expect(body).toContain("t.version <> p_version");
    expect(body).toContain("(t.status = 'closed' and p_status <> 'open')");
    const reply = functionBody("support_admin_reply");
    expect(reply).not.toContain("closed_at");
    expect(reply).toContain("if t.status = 'closed' then");
  });

  it("close and reopen delegate to set_status", () => {
    expect(functionBody("support_admin_close")).toContain(
      "support_admin_set_status(p_number, 'closed', p_version)",
    );
    expect(functionBody("support_admin_reopen")).toContain(
      "support_admin_set_status(p_number, 'open', p_version)",
    );
  });

  it("assignee must hold support.view and notes and assign leave version and updated_at alone", () => {
    expect(functionBody("support_admin_assign")).toContain("support_profile_can_view(p_assignee)");
    expect(functionBody("support_admin_assign")).not.toMatch(/updated_at|version =/);
    expect(functionBody("support_admin_note_add")).not.toMatch(/update public\.support_tickets/);
    expect(functionBody("support_profile_can_view")).toContain("ra.action_key = 'support.view'");
  });

  it("never returns a staff user id or the raw path outside attachment_get", () => {
    for (const name of Object.keys(ADMIN_FUNCTIONS)) {
      const body = functionBody(name);
      expect(body).not.toMatch(/'(authorId|actorId|userId)'/);
      if (name !== "support_admin_get") expect(body).not.toContain("'assigneeId'");
      expect(body).not.toMatch(/\bas (author_user_id|actor_user_id)\b/);
      if (!PATH_AWARE.has(name)) expect(body).not.toContain("storage_path");
    }
    expect(functionBody("support_admin_attachment_get")).toContain("'path', a.storage_path");
  });

  it("exposes the assignee id only in support_admin_get and in no customer function", () => {
    expect(functionBody("support_admin_get")).toContain("'assigneeId', t.assignee_id");
    expect(customerSql).not.toContain("assigneeId");
  });

  it("list returns no e-mail and counts read no personal data", () => {
    expect(functionBody("support_admin_list")).not.toMatch(/email|customer_accounts/);
    expect(functionBody("support_admin_counts")).not.toMatch(
      /email|customer_accounts|subject|body/,
    );
    expect(functionBody("support_admin_get")).toContain("a.email_norm");
  });

  it("escapes like wildcards in the search and caps the page size", () => {
    const body = functionBody("support_admin_list");
    expect(body).toContain(
      "replace(replace(replace(v_query, '\\', '\\\\'), '%', '\\%'), '_', '\\_')",
    );
    expect(body).toContain("least(greatest(coalesce(p_limit, 20), 1), 100)");
  });

  it("only the admin migration reads notes: no customer function mentions them", () => {
    const customerFunctions =
      customerSql.match(/create function public\.customer_support_[\s\S]*?end \$\$;/g) ?? [];
    expect(customerFunctions.length).toBeGreaterThan(0);
    for (const body of customerFunctions) {
      expect(body).not.toContain("support_ticket_notes");
      expect(body).not.toContain("assignee");
    }
    expect(functionBody("support_admin_get")).toContain("public.support_ticket_notes");
  });

  it("does not touch the customer functions or the existing tables", () => {
    expect(sql).not.toMatch(/customer_support_/);
    expect(sql).not.toMatch(/alter table|drop /i);
  });
});

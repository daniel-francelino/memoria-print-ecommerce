import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";

const sql = readFileSync(
  "supabase/migrations/20270202002200_support_assignees_sweep.sql",
  "utf8",
).replace(/^--.*$/gm, "");

const body = (name: string) => {
  const start = sql.indexOf(`create function public.${name}(`);
  expect(start).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf("end $$;", start));
};

describe("support assignees and orphan check migration", () => {
  it("assignees checks support.reply first", () => {
    const text = body("support_admin_assignees");
    const begin = text.indexOf("begin");
    expect(text.slice(begin + 5).trimStart()).toMatch(
      new RegExp(
        `^if not public\\.has_action\\('${Action.Support.Reply.replace(".", "\\.")}'\\) then\\s+raise exception 'forbidden';`,
      ),
    );
    expect(text).toContain("security definer set search_path = public, pg_temp");
  });

  it("assignees returns only id and name of approved staff holding reply and view", () => {
    const text = body("support_admin_assignees");
    expect(text).toContain("returns table (id uuid, name text)");
    expect(text).toContain("select p.id, p.name");
    expect(text).not.toMatch(/p\.email|p\.username|role_id\s*,|r\.key\s*,/);
    expect(text).toContain("p.status = 'approved'");
    expect(text).toContain("ra.action_key = 'support.reply'");
    expect(text).toContain("ra.action_key = 'support.view'");
  });

  it("assignees is revoked from public, anon and service_role and granted to authenticated", () => {
    expect(sql).toContain(
      "revoke all on function public.support_admin_assignees() from public, anon, service_role;",
    );
    expect(sql).toContain(
      "grant execute on function public.support_admin_assignees() to authenticated;",
    );
  });

  it("the orphan check is service role only and ignores referenced and queued paths", () => {
    const text = body("support_attachments_unreferenced");
    expect(text).toContain(
      "not exists (select 1 from public.support_ticket_attachments a where a.storage_path = x.path)",
    );
    expect(text).toContain(
      "not exists (select 1 from public.support_attachment_purge q where q.storage_path = x.path)",
    );
    expect(text).toContain("^support/[0-9a-f]{8}-");
    expect(sql).toContain(
      "revoke all on function public.support_attachments_unreferenced(text[]) from public, anon, authenticated;",
    );
    expect(sql).toContain(
      "grant execute on function public.support_attachments_unreferenced(text[]) to service_role;",
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.support_attachments_unreferenced\(text\[\]\) to [^;]*(anon|public|authenticated)/,
    );
  });

  it("creates no table, policy or table grant", () => {
    expect(sql).not.toMatch(/create table|create policy|grant [^;]*on table/i);
  });
});

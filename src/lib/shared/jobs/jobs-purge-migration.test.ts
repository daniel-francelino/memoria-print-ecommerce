import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20270202003000_jobs_purge.sql", "utf8").replace(
  /^--.*$/gm,
  "",
);

describe("jobs purge migration", () => {
  it("deletes done jobs after 30 days and dead jobs after 90, never queued, running or failed", () => {
    expect(sql).toContain("state = 'done' and completed_at < now() - interval '30 days'");
    expect(sql).toContain("state = 'dead' and updated_at < now() - interval '90 days'");
    expect(sql).not.toMatch(/state\s*=\s*'(queued|running|failed)'/);
  });

  it("is batched, validates the limit and is granted to service_role alone", () => {
    expect(sql).toContain("p_limit not between 1 and 5000");
    expect(sql).toContain("limit p_limit");
    expect(sql).toContain(
      "revoke all on function public.jobs_purge(int) from public, anon, authenticated;",
    );
    expect(sql).toContain("grant execute on function public.jobs_purge(int) to service_role;");
    expect(sql).not.toMatch(
      /grant execute on function public\.jobs_purge\(int\) to (public|anon|authenticated)/,
    );
    expect(sql).toContain("security definer set search_path = public");
  });

  it("opens the delete guard only inside the purge and only for finished rows", () => {
    expect(sql).toContain("set_config('app.jobs_purge', 'on', true)");
    expect(sql).toContain("current_setting('app.jobs_purge', true)");
    expect(sql).toContain("old.state in ('done', 'dead')");
    expect(sql).toContain("raise exception 'gateway_record_immutable'");
    expect(sql).toContain("drop trigger jobs_no_delete_trg on public.jobs;");
    expect(sql).not.toMatch(/truncate/i);
  });
});

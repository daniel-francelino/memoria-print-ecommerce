import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  "supabase/migrations/20261209000100_payment_jobs_notifications.sql",
  "utf8",
).replace(/^--.*$/gm, "");

const trigger = sql.slice(sql.indexOf("create function public.job_dead_notify()"));
const triggerBody = trigger.slice(0, trigger.indexOf("create trigger jobs_dead_notify_trg"));

describe("job.dead notification trigger", () => {
  it("fires for every job kind that turns dead, so email.send is covered", () => {
    expect(triggerBody).toContain("new.state = 'dead' and old.state is distinct from 'dead'");
    expect(triggerBody).not.toMatch(/new\.kind\s*(=|in|like)/);
    expect(sql).toContain("after update of state on public.jobs");
  });

  it("carries the job kind and id only, never the payload", () => {
    expect(triggerBody).toContain("'A tarefa ' || new.kind || ' esgotou as tentativas.'");
    expect(triggerBody).toContain("'job', new.id");
    expect(triggerBody).not.toMatch(/new\.payload|new\.last_error/);
  });
});

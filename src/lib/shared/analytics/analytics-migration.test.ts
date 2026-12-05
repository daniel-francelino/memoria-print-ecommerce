import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANALYTICS_COUNTER_EVENTS } from "@/lib/shared/analytics/events";

const sql = readFileSync("supabase/migrations/20270202002800_shop_analytics.sql", "utf8").replace(
  /^--.*$/gm,
  "",
);
const table = sql.slice(sql.indexOf("create table"), sql.indexOf("alter table"));

describe("shop analytics migration", () => {
  it("stores only day, event, country, product, language and a counter", () => {
    const columns = [...table.matchAll(/^ {2}([a-z_]+) /gm)].map((match) => match[1]);
    expect(columns).toEqual(["day", "event", "country_code", "product_id", "language", "total"]);
    expect(table).not.toMatch(/ip|cookie|agent|visitor|session|customer|email|cart|order/i);
  });

  it("allowlists the same events as the TypeScript constants", () => {
    const list = ANALYTICS_COUNTER_EVENTS.map((event) => `'${event}'`).join(", ");
    expect(sql).toContain(`check (event in (${list}))`);
    expect(sql).toContain(`p_event not in (${list})`);
  });

  it("has RLS on, no table grants and service-role-only writers", () => {
    expect(sql).toContain("alter table public.shop_analytics_daily enable row level security;");
    expect(sql).toContain(
      "revoke all on table public.shop_analytics_daily from public, anon, authenticated, service_role;",
    );
    expect(sql).not.toMatch(/grant [a-z, ]+ on table/);
    for (const fn of [
      "shop_analytics_count(text, uuid, uuid, text)",
      "shop_analytics_purge(int)",
    ]) {
      expect(sql).toContain(
        `revoke all on function public.${fn} from public, anon, authenticated;`,
      );
      expect(sql).toContain(`grant execute on function public.${fn} to service_role;`);
    }
  });

  it("gates the report by shop.view and grants it to authenticated only", () => {
    expect(sql).toContain("has_action('shop.view')");
    expect(sql).toContain(
      "grant execute on function public.shop_analytics_report(date, date) to authenticated;",
    );
    expect(sql).toContain(
      "revoke all on function public.shop_analytics_report(date, date) from public, anon, service_role;",
    );
  });

  it("has no counter functions for checkouts started or paid", () => {
    expect(sql).not.toContain("shop_analytics_count_checkout_begin");
    expect(sql).not.toContain("shop_analytics_count_paid");
    expect(sql).not.toContain("'checkout_begin', 'paid'");
  });

  it("derives started and paid from shop_checkouts as one cohort over whole UTC days", () => {
    const report = sql.slice(
      sql.indexOf("create function public.shop_analytics_report"),
      sql.indexOf("create function public.shop_analytics_purge"),
    );
    expect(report).toContain("from public.shop_checkouts k");
    expect(report).toContain("k.created_at >= v_start and k.created_at < v_end");
    expect(report).toContain("and k.state = 'paid'");
    expect(report).toContain("'counters_since'");
    expect(report).toContain("p_from < (v_today - interval '13 months')::date");
    expect(report).not.toContain("'checkout_begin' and");
  });

  it("purges counters after 13 months", () => {
    expect(sql).toContain("interval '13 months'");
    expect(sql).toContain("p_limit not between 1 and 5000");
  });

  it("builds the conversion from the same checkout cohort and one UTC day boundary", () => {
    const ops = sql.slice(sql.indexOf("create or replace function public.ops_panel_conversion"));
    expect(ops).toContain("'checkouts'");
    expect(ops).toContain("'paid_counted'");
    expect(ops).toContain("count(*) filter (where k.state = 'paid')");
    expect(ops).toContain("p_days - 1");
    expect(ops).not.toContain("shop_analytics_daily");
    expect(ops).not.toContain("v_since");
  });
});

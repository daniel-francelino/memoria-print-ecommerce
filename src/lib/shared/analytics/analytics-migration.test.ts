import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANALYTICS_COUNTER_EVENTS } from "@/lib/shared/analytics/events";
import {
  RenderActor,
  RenderCountryBucket,
  RenderItemKind,
  RenderKind,
  RenderSource,
  UtmMedium,
  UtmSource,
} from "@/lib/shared/analytics/render-constants";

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

const stripComments = (text: string) => text.replace(/^--.*$/gm, "");
const renderSql = stripComments(
  readFileSync("supabase/migrations/20270204000100_shop_render_counters.sql", "utf8"),
);
const reportsSql = stripComments(
  readFileSync("supabase/migrations/20270204000200_shop_render_reports.sql", "utf8"),
);
const renderTable = renderSql.slice(
  renderSql.indexOf("create table public.shop_render_daily"),
  renderSql.indexOf("create unique index"),
);
const list = (values: Record<string, string>) =>
  Object.values(values)
    .map((value) => `'${value}'`)
    .join(", ");

describe("shop render counters migration", () => {
  it("stores only the contract columns and none that identify a person", () => {
    const columns = [...renderTable.matchAll(/^ {2}([a-z_]+) {2,}/gm)].map((match) => match[1]);
    expect(columns).toEqual([
      "day",
      "kind",
      "country_code",
      "language",
      "product_id",
      "collection_id",
      "actor",
      "source_class",
      "ref_host",
      "utm_source",
      "utm_medium",
      "rule_version",
      "total",
    ]);
    for (const column of columns)
      expect(column).not.toMatch(/ip|agent|visitor|session|cookie|url|query|path|order|customer/);
  });

  it("allowlists the same values as the TypeScript constants", () => {
    expect(renderTable).toContain(`check (kind in (${list(RenderKind)}))`);
    expect(renderTable).toContain(`check (actor in (${list(RenderActor)}))`);
    expect(renderTable).toContain(`check (source_class in (${list(RenderSource)}))`);
    expect(renderTable).toContain(`check (utm_source in ('', ${list(UtmSource)}))`);
    expect(renderTable).toContain(`check (utm_medium in ('', ${list(UtmMedium)}))`);
  });

  it("has the kill switch off by default and RLS with no grants", () => {
    expect(renderSql).toContain(
      "add column analytics_render_enabled boolean not null default false;",
    );
    expect(renderSql).toContain("alter table public.shop_render_daily enable row level security;");
    expect(renderSql).toContain(
      "revoke all on table public.shop_render_daily from public, anon, authenticated, service_role;",
    );
    expect(renderSql).not.toMatch(/grant [a-z, ]+ on table/);
  });

  it("returns early on the kill switch and grants the writer to service_role only", () => {
    const fn = renderSql.slice(renderSql.indexOf("create function public.shop_render_count"));
    expect(fn.indexOf("analytics_render_enabled")).toBeLessThan(fn.indexOf("analytics_invalid"));
    const signature =
      "shop_render_count(text, text, text, uuid, text, text, text, text, text, text, smallint)";
    expect(renderSql).toContain(
      `revoke all on function public.${signature} from public, anon, authenticated;`,
    );
    expect(renderSql).toContain(`grant execute on function public.${signature} to service_role;`);
  });

  it("purges both tables after 13 months", () => {
    expect(renderSql).toContain(
      "create or replace function public.shop_analytics_purge(p_limit int)",
    );
    expect(renderSql).toContain("delete from public.shop_render_daily");
    expect(renderSql).toContain("interval '13 months'");
  });

  it("gates the reports by shop.view and keeps the window helper ungranted", () => {
    expect(reportsSql.match(/has_action\('shop\.view'\)/g)).toHaveLength(3);
    for (const fn of ["shop_traffic_report", "shop_sources_report", "shop_items_report"]) {
      expect(reportsSql).toContain(
        `grant execute on function public.${fn}(date, date) to authenticated;`,
      );
      expect(reportsSql).toContain(
        `revoke all on function public.${fn}(date, date) from public, anon, service_role;`,
      );
    }
    expect(reportsSql).toContain(
      "revoke all on function public.shop_analytics_window(date, date) from public, anon, authenticated, service_role;",
    );
    expect(reportsSql).not.toMatch(/grant execute on function public\.shop_analytics_window/);
  });
});

const countrySql = stripComments(
  readFileSync("supabase/migrations/20270205000100_shop_country_dimension.sql", "utf8"),
);
const countryReportsSql = stripComments(
  readFileSync("supabase/migrations/20270205000200_shop_country_reports.sql", "utf8"),
);
const tableBody = (name: string) =>
  countrySql.slice(
    countrySql.indexOf(`create table public.${name}`),
    countrySql.indexOf(");", countrySql.indexOf(`create table public.${name}`)),
  );
const columnsOf = (name: string) =>
  [...tableBody(name).matchAll(/^ {2}([a-z_]+) {2,}/gm)].map((match) => match[1]);

describe("shop country dimension migration", () => {
  it("keeps country away from items and items away from country", () => {
    expect(countrySql).toContain("drop column product_id;");
    expect(countrySql).toContain("drop column collection_id;");
    expect(columnsOf("shop_render_item_daily")).toEqual([
      "day",
      "kind",
      "product_id",
      "collection_id",
      "actor",
      "rule_version",
      "total",
    ]);
    expect(columnsOf("shop_bag_country_daily")).toEqual(["day", "country_code", "total"]);
    for (const table of ["shop_render_item_daily", "shop_bag_country_daily"])
      for (const column of columnsOf(table))
        expect(column).not.toMatch(/ip|agent|visitor|session|cookie|url|query|path|order|customer/);
  });

  it("allowlists the same values as the TypeScript constants", () => {
    expect(tableBody("shop_render_item_daily")).toContain(
      `check (kind in (${list(RenderItemKind)}))`,
    );
    expect(tableBody("shop_render_item_daily")).toContain(
      `check (actor in (${list(RenderActor)}))`,
    );
    expect(countrySql).toContain(`country_code = '${RenderCountryBucket.Tor}'`);
    expect(countrySql).toContain(`'${RenderCountryBucket.Missing}' end`);
  });

  it("has RLS with no grants and a service_role-only writer", () => {
    for (const table of ["shop_render_item_daily", "shop_bag_country_daily"]) {
      expect(countrySql).toContain(`alter table public.${table} enable row level security;`);
      expect(countrySql).toContain(
        `revoke all on table public.${table} from public, anon, authenticated, service_role;`,
      );
    }
    expect(countrySql).not.toMatch(/grant [a-z, ]+ on table/);
    expect(countrySql).toContain(
      "revoke all on function public.shop_bag_country_count(text) from public, anon, authenticated;",
    );
    expect(countrySql).toContain(
      "grant execute on function public.shop_bag_country_count(text) to service_role;",
    );
  });

  it("purges the new tables and gates the bag report by shop.view", () => {
    expect(countrySql).toContain("delete from public.shop_render_item_daily");
    expect(countrySql).toContain("delete from public.shop_bag_country_daily");
    expect(countryReportsSql.match(/has_action\('shop\.view'\)/g)).toHaveLength(2);
    expect(countryReportsSql).toContain(
      "grant execute on function public.shop_bag_country_report(date, date) to authenticated;",
    );
    expect(countryReportsSql).toContain(
      "revoke all on function public.shop_bag_country_report(date, date) from public, anon, service_role;",
    );
  });
});

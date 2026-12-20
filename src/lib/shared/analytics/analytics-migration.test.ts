import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { ACCOUNT_GATE_EVENTS, ANALYTICS_COUNTER_EVENTS } from "@/lib/shared/analytics/events";
import {
  CITY_CAP_PER_COUNTRY_DAY,
  CITY_MAX_LENGTH,
  CITY_MIN_WINDOW_DAYS,
  CityColumn,
  RenderActor,
  RenderCityBucket,
  RenderCountryBucket,
  RenderItemKind,
  RenderKind,
  RenderSource,
  UtmMedium,
  UtmSource,
} from "@/lib/shared/analytics/render-constants";

const SMALL_CELL_LIMIT = 5;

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

const citySql = stripComments(
  readFileSync("supabase/migrations/20270205000300_shop_city_dimension.sql", "utf8"),
);
const cityReportSql = stripComments(
  readFileSync("supabase/migrations/20270205000400_shop_city_report.sql", "utf8"),
);
const cityTableBody = citySql.slice(
  citySql.indexOf("create table public.shop_render_city_daily"),
  citySql.indexOf("primary key", citySql.indexOf("create table public.shop_render_city_daily")),
);
const cityColumns = [...cityTableBody.matchAll(/^ {2}([a-z_]+) {2,}/gm)].map((match) => match[1]);

describe("shop city dimension migration", () => {
  it("stores only the five contract columns and none that locate or identify a person", () => {
    expect(cityColumns).toEqual(["day", "country_code", "actor", "rule_version", "cities"]);
    for (const column of cityColumns)
      expect(column).not.toMatch(
        /ip|agent|visitor|session|cookie|url|query|path|order|customer|region|postal|lat|lon|timezone|asn|product|collection|source|utm|language|kind/,
      );
  });

  it("keeps the city switch off by default and allowlists the same actors", () => {
    expect(citySql).toContain("add column analytics_city_enabled boolean not null default false;");
    expect(cityTableBody).toContain(`check (actor in (${list(RenderActor)}))`);
    expect(cityTableBody).toContain("jsonb_typeof(cities) = 'object'");
    expect(cityTableBody).toContain(
      `country_code not in ('${RenderCountryBucket.Unknown}', '${RenderCountryBucket.Missing}')`,
    );
  });

  it("mirrors the city constants", () => {
    expect(citySql).toContain(`'${RenderCityBucket.Unknown}'`);
    expect(citySql).toContain(`'${RenderCityBucket.Other}'`);
    expect(citySql).toContain(`k not like '~%') < ${CITY_CAP_PER_COUNTRY_DAY}`);
    expect(citySql).toContain(`not between 1 and ${CITY_MAX_LENGTH}`);
    expect(Object.values(RenderCityBucket).every((bucket) => bucket.startsWith("~"))).toBe(true);
  });

  it("has RLS with no grants, a service_role-only writer and a kill switch before validation", () => {
    expect(citySql).toContain(
      "alter table public.shop_render_city_daily enable row level security;",
    );
    expect(citySql).toContain(
      "revoke all on table public.shop_render_city_daily from public, anon, authenticated, service_role;",
    );
    expect(citySql).not.toMatch(/grant [a-z, ]+ on table/);
    const fn = citySql.slice(citySql.indexOf("create function public.shop_city_count"));
    expect(fn.indexOf("analytics_city_enabled")).toBeLessThan(fn.indexOf("analytics_invalid"));
    expect(fn).toContain("analytics_render_enabled");
    const signature = "shop_city_count(text, text, text, smallint)";
    expect(citySql).toContain(
      `revoke all on function public.${signature} from public, anon, authenticated;`,
    );
    expect(citySql).toContain(`grant execute on function public.${signature} to service_role;`);
    expect(citySql).not.toContain("has_action");
  });

  it("purges the city table last with the same signature and grants", () => {
    expect(citySql).toContain(
      "create or replace function public.shop_analytics_purge(p_limit int)",
    );
    expect(citySql.indexOf("delete from public.shop_bag_country_daily")).toBeLessThan(
      citySql.indexOf("delete from public.shop_render_city_daily"),
    );
    expect(citySql).toContain("interval '13 months'");
    expect(citySql).toContain(
      "grant execute on function public.shop_analytics_purge(int) to service_role;",
    );
  });

  it("gates the city report by shop.view and grants it to authenticated only", () => {
    expect(cityReportSql.match(/has_action\('shop\.view'\)/g)).toHaveLength(1);
    expect(cityReportSql).toContain(
      "grant execute on function public.shop_city_report(date, date, text) to authenticated;",
    );
    expect(cityReportSql).toContain(
      "revoke all on function public.shop_city_report(date, date, text) from public, anon, service_role;",
    );
  });
});

const hardeningSql = stripComments(
  readFileSync("supabase/migrations/20270205000500_shop_city_hardening.sql", "utf8"),
);

describe("shop city hardening migration", () => {
  it("constrains the stored object without touching applied migrations", () => {
    expect(hardeningSql).toContain("shop_render_city_daily_values_positive");
    expect(hardeningSql).toContain("shop_render_city_daily_sentinel_keys");
    expect(hardeningSql).toContain("shop_render_city_daily_key_cap");
    expect(hardeningSql).toContain(`<= ${CITY_CAP_PER_COUNTRY_DAY}`);
    for (const bucket of Object.values(RenderCityBucket))
      expect(hardeningSql).toContain(`@ != "${bucket}"`);
    expect(hardeningSql).toContain("drop index public.shop_render_city_daily_day_idx;");
  });

  it("replaces the writer with an allowlist, same cap and same grants", () => {
    const fn = hardeningSql.slice(
      hardeningSql.indexOf("create or replace function public.shop_city_count"),
      hardeningSql.indexOf("create or replace function public.shop_city_report"),
    );
    expect(fn).toContain(`k not like '~%') < ${CITY_CAP_PER_COUNTRY_DAY}`);
    expect(fn).toContain(`not between 1 and ${CITY_MAX_LENGTH}`);
    expect(fn).toContain("[[:alpha:]");
    expect(fn).not.toContain("[[:cntrl:]");
    expect(fn.indexOf("analytics_city_enabled")).toBeLessThan(fn.indexOf("analytics_invalid"));
    const signature = "shop_city_count(text, text, text, smallint)";
    expect(hardeningSql).toContain(
      `revoke all on function public.${signature} from public, anon, authenticated;`,
    );
    expect(hardeningSql).toContain(
      `grant execute on function public.${signature} to service_role;`,
    );
  });

  it("masks the report on the server with the documented minimum window", () => {
    expect(hardeningSql.match(/has_action\('shop\.view'\)/g)).toHaveLength(1);
    expect(hardeningSql).toContain(`p_to - p_from + 1 < ${CITY_MIN_WINDOW_DAYS}`);
    expect(hardeningSql).toContain(`r.total >= ${SMALL_CELL_LIMIT}`);
    expect(hardeningSql).toContain(`f.total between 1 and ${SMALL_CELL_LIMIT - 1}`);
    for (const column of Object.values(CityColumn)) expect(hardeningSql).toContain(`'${column}'`);
    expect(hardeningSql).toContain(
      "grant execute on function public.shop_city_report(date, date, text) to authenticated;",
    );
    expect(hardeningSql).toContain(
      "revoke all on function public.shop_city_report(date, date, text) from public, anon, service_role;",
    );
  });
});

const geoMinimumSql = stripComments(
  readFileSync("supabase/migrations/20270225000100_shop_city_report_geo_minimum.sql", "utf8"),
);

describe("shop city report geo minimum migration", () => {
  it("returns every city cell with at least one visit and keeps the guards", () => {
    expect(geoMinimumSql.match(/has_action\('shop\.view'\)/g)).toHaveLength(1);
    expect(geoMinimumSql).toContain(`p_to - p_from + 1 < ${CITY_MIN_WINDOW_DAYS}`);
    expect(geoMinimumSql).toContain("where r.total >= 1");
    expect(geoMinimumSql).not.toContain("between 1 and");
    expect(geoMinimumSql).not.toContain("null::bigint");
    expect(geoMinimumSql).toContain(
      "grant execute on function public.shop_city_report(date, date, text) to authenticated;",
    );
    expect(geoMinimumSql).toContain(
      "revoke all on function public.shop_city_report(date, date, text) from public, anon, service_role;",
    );
  });
});

describe("account gate counters migration", () => {
  const gateSql = readFileSync(
    "supabase/migrations/20270212000400_account_gate_counters.sql",
    "utf8",
  ).replace(/^--.*$/gm, "");

  it("allowlists exactly the base events plus the two gate events in the table and the function", () => {
    const list = [...ANALYTICS_COUNTER_EVENTS, ...ACCOUNT_GATE_EVENTS]
      .map((event) => `'${event}'`)
      .join(", ");
    expect(gateSql).toContain(`check (event in (${list}))`);
    expect(gateSql).toContain(`p_event not in (${list})`);
  });

  it("adds no column, no identifier and keeps the grants", () => {
    expect(gateSql).not.toMatch(/add column|create table/i);
    expect(gateSql).not.toMatch(/\b(ip|cookie|agent|visitor|session|customer|email)\b/i);
    expect(gateSql).toContain(
      "revoke all on function public.shop_analytics_count(text, uuid, uuid, text) from public, anon, authenticated;",
    );
    expect(gateSql).toContain(
      "grant execute on function public.shop_analytics_count(text, uuid, uuid, text) to service_role;",
    );
  });
});

const clientSql = stripComments(
  readFileSync("supabase/migrations/20270213000100_shop_client_events.sql", "utf8"),
);
const clientReportSql = stripComments(
  readFileSync("supabase/migrations/20270213000200_shop_client_events_report.sql", "utf8"),
);
const clientTable = clientSql.slice(
  clientSql.indexOf("create table public.shop_client_event_daily"),
  clientSql.indexOf("create unique index"),
);
const clientColumns = [...clientTable.matchAll(/^ {2}([a-z_]+) {2,}/gm)].map((match) => match[1]);
const quoted = (values: Record<string, string>) =>
  Object.values(values)
    .map((value) => `'${value}'`)
    .join(", ");

describe("shop client events migration", () => {
  it("stores only the contract columns and none that identify or locate a person", () => {
    expect(clientColumns).toEqual([
      "day",
      "event",
      "origin",
      "product_id",
      "collection_id",
      "language",
      "country_code",
      "rule_version",
      "total",
    ]);
    for (const column of clientColumns)
      expect(column).not.toMatch(
        /ip|agent|visitor|session|cookie|url|query|path|referrer|utm|order|customer|email|actor|city|token/,
      );
  });

  it("keeps the kill switch off by default and mirrors the TypeScript constants", () => {
    expect(clientSql).toContain(
      "add column analytics_client_enabled boolean not null default false;",
    );
    expect(clientTable).toContain(`check (event in (${quoted(ClientEvent)}))`);
    expect(clientTable).toContain(`check (origin in ('', ${quoted(ClientEventOrigin)}))`);
    const fn = clientSql.slice(clientSql.indexOf("create function public.shop_client_event_count"));
    expect(fn.indexOf("analytics_client_enabled")).toBeLessThan(fn.indexOf("analytics_invalid"));
    expect(fn).toContain(`p_event not in (${quoted(ClientEvent)})`);
    expect(fn).toContain(`v_origin not in ('', ${quoted(ClientEventOrigin)})`);
  });

  it("has RLS with no grants and a service_role-only writer", () => {
    expect(clientSql).toContain(
      "alter table public.shop_client_event_daily enable row level security;",
    );
    expect(clientSql).toContain(
      "revoke all on table public.shop_client_event_daily from public, anon, authenticated, service_role;",
    );
    expect(clientSql).not.toMatch(/grant [a-z, ]+ on table/);
    const signature = "shop_client_event_count(text, text, uuid, text, text, smallint)";
    expect(clientSql).toContain(
      `revoke all on function public.${signature} from public, anon, authenticated;`,
    );
    expect(clientSql).toContain(`grant execute on function public.${signature} to service_role;`);
    expect(clientSql).not.toContain("has_action");
  });

  it("purges the client table last with the same signature and grants", () => {
    expect(clientSql).toContain(
      "create or replace function public.shop_analytics_purge(p_limit int)",
    );
    expect(clientSql.indexOf("delete from public.shop_render_city_daily")).toBeLessThan(
      clientSql.indexOf("delete from public.shop_client_event_daily"),
    );
    expect(clientSql).toContain("interval '13 months'");
    expect(clientSql).toContain(
      "grant execute on function public.shop_analytics_purge(int) to service_role;",
    );
  });

  it("gates the report by shop.view and grants it to authenticated only", () => {
    expect(clientReportSql.match(/has_action\('shop\.view'\)/g)).toHaveLength(1);
    expect(clientReportSql).toContain("shop_analytics_window(p_from, p_to)");
    expect(clientReportSql).toContain(
      "grant execute on function public.shop_client_events_report(date, date) to authenticated;",
    );
    expect(clientReportSql).toContain(
      "revoke all on function public.shop_client_events_report(date, date) from public, anon, service_role;",
    );
  });
});

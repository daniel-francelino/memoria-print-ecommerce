import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";
import {
  TAB_CLIENT,
  TAB_COUNTRIES,
  TAB_CRAWLERS,
  TAB_FUNNEL,
  TAB_ITEMS,
  TAB_SOURCES,
  TAB_TRAFFIC,
} from "@/lib/analytics/overview/analytics-texts";
import {
  analyticsNavigation,
  inAnalyticsSpace,
  isActive,
  inSiteSpace,
  navigation,
  visibleNavigation,
  type NavItem,
} from "./nav-config";

const ANALYTICS_PATH = "/admin/analytics";
const OVERVIEW_TITLE = "Visão geral";
const CONSENT_NAV_TITLE = "Com consentimento";
const ANALYTICS_TITLES = [
  OVERVIEW_TITLE,
  "Tráfego",
  "Países e cidades",
  "Origens",
  "Funil",
  "Produtos e coleções",
  "Rastreadores",
  "Com consentimento",
];

const withActions = (actions: string[]) => ({ actions });

const flatten = (items: NavItem[]): NavItem[] =>
  items.flatMap((item) => [item, ...flatten(item.children ?? [])]);

describe("inAnalyticsSpace", () => {
  it("matches the analytics path and its children only", () => {
    expect(inAnalyticsSpace(ANALYTICS_PATH)).toBe(true);
    expect(inAnalyticsSpace(`${ANALYTICS_PATH}/traffic`)).toBe(true);
    expect(inAnalyticsSpace(`${ANALYTICS_PATH}-x`)).toBe(false);
    expect(inAnalyticsSpace("/admin")).toBe(false);
  });

  it("never overlaps with the site space", () => {
    for (const path of [ANALYTICS_PATH, "/admin/site", "/admin/site/pages", "/admin"]) {
      expect(inSiteSpace(path) && inAnalyticsSpace(path)).toBe(false);
    }
  });
});

describe("visibleNavigation", () => {
  it("shows every analysis item with shop.view", () => {
    const sections = visibleNavigation(withActions([Action.Shop.View]), ANALYTICS_PATH);
    expect(sections).toHaveLength(1);
    expect(sections[0]?.items.map((item) => item.title)).toEqual(ANALYTICS_TITLES);
  });

  it("has no empty section without shop.view", () => {
    expect(visibleNavigation(withActions([]), ANALYTICS_PATH)).toEqual([]);
  });

  it("keeps analytics out of the ERP navigation", () => {
    const targets = navigation.flatMap((section) => flatten(section.items)).map((item) => item.to);
    expect(targets).not.toContain(ANALYTICS_PATH);
    expect(targets.filter((target) => target?.startsWith(ANALYTICS_PATH))).toEqual([]);
  });
});

describe("analytics navigation", () => {
  const items = analyticsNavigation.flatMap((section) => flatten(section.items));

  it("gates every item with shop.view", () => {
    for (const item of items) expect(item.action).toBe(Action.Shop.View);
  });

  it("targets only analytics paths without duplicates", () => {
    const targets = items.map((item) => item.to);
    for (const target of targets) expect(target?.startsWith(ANALYTICS_PATH)).toBe(true);
    expect(new Set(targets).size).toBe(targets.length);
  });

  it("marks only the overview as exact", () => {
    expect(items.filter((item) => item.exact).map((item) => item.title)).toEqual([OVERVIEW_TITLE]);
  });

  it("activates only the matching item on a child route", () => {
    const active = (path: string) =>
      items.filter((item) => isActive(item, path)).map((item) => item.title);
    expect(active(`${ANALYTICS_PATH}/traffic`)).toEqual([TAB_TRAFFIC]);
    expect(active(`${ANALYTICS_PATH}/funnel`)).toEqual([TAB_FUNNEL]);
    expect(active(ANALYTICS_PATH)).toEqual([OVERVIEW_TITLE]);
  });

  it("keeps sidebar labels equal to the page titles", () => {
    const titles = items.map((item) => item.title);
    for (const title of [
      TAB_TRAFFIC,
      TAB_COUNTRIES,
      TAB_SOURCES,
      TAB_FUNNEL,
      TAB_ITEMS,
      TAB_CRAWLERS,
    ]) {
      expect(titles).toContain(title);
    }
  });

  it("documents the known consent label mismatch between sidebar and page title", () => {
    expect(TAB_CLIENT).not.toBe(CONSENT_NAV_TITLE);
    expect(items.map((item) => item.title)).toContain(CONSENT_NAV_TITLE);
  });
});

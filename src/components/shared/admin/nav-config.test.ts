import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";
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
const CONSENT_NAV_TITLE = "Visitantes";
const ANALYTICS_GROUPS = ["Loja", "Diagnóstico", "Privacidade"];
const OVERVIEW_TITLE = "Visão geral";
const ANALYTICS_TITLES = [
  OVERVIEW_TITLE,
  "Funil",
  "Tráfego",
  "Origens",
  "Países e cidades",
  "Produtos e coleções",
  "Rastreadores",
  CONSENT_NAV_TITLE,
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
    expect(sections.map((section) => section.label)).toEqual(ANALYTICS_GROUPS);
    expect(sections.flatMap((section) => section.items.map((item) => item.title))).toEqual(
      ANALYTICS_TITLES,
    );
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
    expect(active(`${ANALYTICS_PATH}/traffic`)).toEqual(["Tráfego"]);
    expect(active(`${ANALYTICS_PATH}/funnel`)).toEqual(["Funil"]);
    expect(active(ANALYTICS_PATH)).toEqual([OVERVIEW_TITLE]);
  });
});

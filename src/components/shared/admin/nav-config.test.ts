import { describe, expect, it } from "vitest";
import { Action } from "@/lib/shared/auth/actions";
import {
  inAnalyticsSpace,
  inSiteSpace,
  navigation,
  visibleNavigation,
  type NavItem,
} from "./nav-config";

const ANALYTICS_PATH = "/admin/analytics";
const OVERVIEW_TITLE = "Visão geral";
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

import { describe, expect, it } from "vitest";
import { analyticsNavigation } from "@/components/shared/admin/nav-config";
import {
  TAB_CLIENT,
  TAB_COUNTRIES,
  TAB_CRAWLERS,
  TAB_FUNNEL,
  TAB_ITEMS,
  TAB_SOURCES,
  TAB_TRAFFIC,
} from "@/lib/analytics/overview/analytics-texts";

const CONSENT_NAV_TITLE = "Visitantes";
const sidebarTitles = analyticsNavigation.flatMap((section) =>
  section.items.map((item) => item.title),
);

describe("analytics sidebar titles", () => {
  it("equal the page title constants", () => {
    for (const title of [
      TAB_TRAFFIC,
      TAB_COUNTRIES,
      TAB_SOURCES,
      TAB_FUNNEL,
      TAB_ITEMS,
      TAB_CRAWLERS,
    ]) {
      expect(sidebarTitles).toContain(title);
    }
  });

  it("differ from the page title only for consent, a known and accepted mismatch", () => {
    expect(sidebarTitles).toContain(CONSENT_NAV_TITLE);
    expect(sidebarTitles).not.toContain(TAB_CLIENT);
  });
});

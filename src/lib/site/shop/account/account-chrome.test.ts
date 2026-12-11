import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AccountChrome,
  AccountNavSection,
  accountChromeOf,
  accountNavSectionOf,
} from "@/lib/site/shop/account/account-chrome";

const ROUTE_DIR = "src/routes/(site)/_store/$lang/account/_auth";
const FLOW_ROUTE_FILES = ["reset-password.tsx", "settings.email.tsx", "settings.delete.tsx"];
const APP_ROUTE_FILES = [
  "index.tsx",
  "favorites.tsx",
  "support.index.tsx",
  "settings.index.tsx",
  "settings.sessions.tsx",
  "addresses.tsx",
];
const NONE_DECLARATION = "accountChrome: AccountChrome.None";

describe("accountChromeOf", () => {
  it("defaults to the full chrome", () => {
    expect(accountChromeOf([])).toBe(AccountChrome.Full);
    expect(accountChromeOf([{}, { staticData: {} }])).toBe(AccountChrome.Full);
  });

  it("lets the deepest declaration decide", () => {
    expect(
      accountChromeOf([
        { staticData: { accountChrome: AccountChrome.Full } },
        { staticData: { accountChrome: AccountChrome.None } },
      ]),
    ).toBe(AccountChrome.None);
    expect(
      accountChromeOf([
        { staticData: { accountChrome: AccountChrome.None } },
        { staticData: { accountChrome: AccountChrome.Full } },
      ]),
    ).toBe(AccountChrome.Full);
  });

  it("skips matches that declare nothing", () => {
    expect(accountChromeOf([{ staticData: { accountChrome: AccountChrome.None } }, {}])).toBe(
      AccountChrome.None,
    );
  });
});

describe("flow routes", () => {
  it.each(FLOW_ROUTE_FILES)("%s declares no chrome", (file) => {
    expect(readFileSync(`${ROUTE_DIR}/${file}`, "utf8")).toContain(NONE_DECLARATION);
  });

  it.each(APP_ROUTE_FILES)("%s keeps the full chrome", (file) => {
    expect(readFileSync(`${ROUTE_DIR}/${file}`, "utf8")).not.toContain(NONE_DECLARATION);
  });
});

describe("accountNavSectionOf", () => {
  it("maps the account root and order detail to orders", () => {
    expect(accountNavSectionOf("/pt/account")).toBe(AccountNavSection.Orders);
    expect(accountNavSectionOf("/pt/account/")).toBe(AccountNavSection.Orders);
    expect(accountNavSectionOf("/pt/account/orders/OS-1")).toBe(AccountNavSection.Orders);
  });

  it("maps favorites, support and the settings area", () => {
    expect(accountNavSectionOf("/pt/account/favorites")).toBe(AccountNavSection.Favorites);
    expect(accountNavSectionOf("/en/account/support/new")).toBe(AccountNavSection.Support);
    expect(accountNavSectionOf("/pt/account/settings/email")).toBe(AccountNavSection.Settings);
    expect(accountNavSectionOf("/pt/account/settings/sessions")).toBe(AccountNavSection.Settings);
    expect(accountNavSectionOf("/pt/account/addresses")).toBe(AccountNavSection.Addresses);
  });

  it("returns null outside the account or for unknown pages", () => {
    expect(accountNavSectionOf("/pt/bag")).toBeNull();
    expect(accountNavSectionOf("/pt/account/sign-in")).toBeNull();
  });
});

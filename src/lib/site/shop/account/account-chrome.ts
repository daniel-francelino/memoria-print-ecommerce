import { AccountRoute, StoreRoute, storeLocationOf } from "@/lib/shared/content/store-paths";

export const AccountChrome = { Full: "full", None: "none" } as const;
export type AccountChrome = (typeof AccountChrome)[keyof typeof AccountChrome];

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    accountChrome?: AccountChrome;
  }
}

type ChromeMatch = { staticData?: { accountChrome?: AccountChrome | undefined } | undefined };

export const accountChromeOf = (matches: readonly ChromeMatch[]): AccountChrome => {
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const chrome = matches[index]?.staticData?.accountChrome;
    if (chrome !== undefined) return chrome;
  }
  return AccountChrome.Full;
};

export const AccountNavSection = {
  Orders: "orders",
  Favorites: "favorites",
  Addresses: "addresses",
  Support: "support",
  Settings: "settings",
} as const;
export type AccountNavSection = (typeof AccountNavSection)[keyof typeof AccountNavSection];

const SECTION_OF_ROUTE: Record<string, AccountNavSection> = {
  [AccountRoute.Orders]: AccountNavSection.Orders,
  [AccountRoute.Favorites]: AccountNavSection.Favorites,
  [AccountRoute.Support]: AccountNavSection.Support,
  [AccountRoute.Settings]: AccountNavSection.Settings,
  [AccountRoute.Addresses]: AccountNavSection.Addresses,
};

export const accountNavSectionOf = (internalPathname: string): AccountNavSection | null => {
  const location = storeLocationOf(internalPathname);
  if (location === null || location.route !== StoreRoute.Account) return null;
  const first = location.rest[0];
  if (first === undefined || first === "") return AccountNavSection.Orders;
  return SECTION_OF_ROUTE[first] ?? null;
};

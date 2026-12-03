import { describe, expect, it } from "vitest";
import {
  ACCOUNT_PATH,
  accountOrderPath,
  isAccountPath,
  resolveReturnTo,
  safeReturnTo,
} from "./account-paths";

describe("safeReturnTo", () => {
  it("accepts account paths and keeps the query", () => {
    expect(safeReturnTo("/account")).toBe("/account");
    expect(safeReturnTo("/account/orders/123")).toBe("/account/orders/123");
    expect(safeReturnTo("/account/settings?tab=a")).toBe("/account/settings?tab=a");
    expect(safeReturnTo("/account/sign-instructions")).toBe("/account/sign-instructions");
  });

  it("drops the fragment", () => {
    expect(safeReturnTo("/account/orders#x")).toBe("/account/orders");
  });

  it.each([
    "/accounts",
    "/accountx/orders",
    "/",
    "/checkout",
    "//evil.com",
    "//account",
    "/\\evil.com",
    "/account\\..\\x",
    "https://evil.com/account",
    "javascript:alert(1)",
    "account/orders",
    "/account/../checkout",
    "/account/%2e%2e/checkout",
    "/account\n/x",
    "",
  ])("rejects %j", (value) => {
    expect(safeReturnTo(value)).toBeNull();
  });

  it("rejects non strings and very long values", () => {
    expect(safeReturnTo(undefined)).toBeNull();
    expect(safeReturnTo(42)).toBeNull();
    expect(safeReturnTo(`/account/${"a".repeat(600)}`)).toBeNull();
  });
});

describe("resolveReturnTo", () => {
  it("falls back to the account home", () => {
    expect(resolveReturnTo("/checkout")).toBe(ACCOUNT_PATH);
    expect(resolveReturnTo(null, "/account/settings")).toBe("/account/settings");
  });

  it("keeps a valid value", () => {
    expect(resolveReturnTo("/account/orders/1")).toBe("/account/orders/1");
  });
});

describe("accountOrderPath", () => {
  it("encodes the number", () => {
    expect(accountOrderPath("10 1")).toBe("/account/orders/10%201");
  });
});

describe("isAccountPath", () => {
  it("matches the account area and its subpaths only", () => {
    expect(isAccountPath("/account")).toBe(true);
    expect(isAccountPath("/account/sign-in")).toBe(true);
    expect(isAccountPath("/account/settings/sessions")).toBe(true);
  });

  it("does not match other store paths", () => {
    expect(isAccountPath("/")).toBe(false);
    expect(isAccountPath("/accounts")).toBe(false);
    expect(isAccountPath("/account-help")).toBe(false);
    expect(isAccountPath("/en/colecoes")).toBe(false);
  });
});

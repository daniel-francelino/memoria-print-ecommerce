import { describe, expect, it } from "vitest";
import { checkoutPath } from "@/lib/shared/content/store-paths";
import { accountOrderPath, resolveReturnTo, safeReturnTo } from "./account-paths";

const HOME = "/pt/conta";

describe("safeReturnTo", () => {
  it("accepts account paths in any language and keeps the query", () => {
    expect(safeReturnTo("/pt/conta")).toBe("/pt/conta");
    expect(safeReturnTo("/pt/conta/pedidos/123")).toBe("/pt/conta/pedidos/123");
    expect(safeReturnTo("/en/account/settings?tab=a")).toBe("/en/account/settings?tab=a");
    expect(safeReturnTo("/es/cuenta/soporte/4")).toBe("/es/cuenta/soporte/4");
  });

  it.each(["pt", "en", "es"] as const)("accepts exactly the checkout path for %s", (language) => {
    const path = checkoutPath(language);
    expect(safeReturnTo(path)).toBe(path);
  });

  it("drops the fragment", () => {
    expect(safeReturnTo("/pt/conta/pedidos#x")).toBe("/pt/conta/pedidos");
  });

  it.each([
    "/pt/contas",
    "/pt/conta/entrar",
    "/pt/conta/entrar/codigo",
    "/en/account/sign-in",
    "/pt/account/orders",
    "/pt/conta/orders",
    "/conta/pedidos",
    "/account/orders",
    "/xx/conta",
    "/",
    "/pt/pagamento?x=1",
    "/pt/pagamento?",
    "/pt/pagamento#x",
    "/pt/pagamento/",
    "/pt/pagamento/extra",
    "/pt/Pagamento",
    "/pt/%70agamento",
    "/pt/pagamento\\x",
    "/pt/pagamento\n",
    "/pt/checkout",
    "/en/pagamento",
    "/es/pagamento",
    "/pt/bag",
    "/pt/sacola",
    "/en/thanks",
    "/pagamento",
    "//pt/pagamento",
    "//evil.com",
    "//pt/conta",
    "/\\evil.com",
    "/pt/conta\\..\\x",
    "https://evil.com/pt/conta",
    "javascript:alert(1)",
    "pt/conta/pedidos",
    "/pt/conta/../pagamento",
    "/pt/conta/%2e%2e/pagamento",
    "/pt/conta\n/x",
    "",
  ])("rejects %j", (value) => {
    expect(safeReturnTo(value)).toBeNull();
  });

  it("rejects non strings and very long values", () => {
    expect(safeReturnTo(undefined)).toBeNull();
    expect(safeReturnTo(42)).toBeNull();
    expect(safeReturnTo(`/pt/conta/${"a".repeat(600)}`)).toBeNull();
  });
});

describe("resolveReturnTo", () => {
  it("falls back to the given destination", () => {
    expect(resolveReturnTo("/pt/pagamento?x=1", HOME)).toBe(HOME);
    expect(resolveReturnTo(null, "/pt/conta/definicoes")).toBe("/pt/conta/definicoes");
  });

  it("keeps the checkout path", () => {
    expect(resolveReturnTo("/pt/pagamento", HOME)).toBe("/pt/pagamento");
  });

  it("keeps a valid value", () => {
    expect(resolveReturnTo("/pt/conta/pedidos/1", HOME)).toBe("/pt/conta/pedidos/1");
  });
});

describe("accountOrderPath", () => {
  it("encodes the number and localizes the segments", () => {
    expect(accountOrderPath("pt", "10 1")).toBe("/pt/conta/pedidos/10%201");
    expect(accountOrderPath("en", "MP-7K2Q-9XM4")).toBe("/en/account/orders/MP-7K2Q-9XM4");
  });
});

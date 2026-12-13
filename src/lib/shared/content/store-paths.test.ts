import { describe, expect, it } from "vitest";
import {
  AccountRoute,
  StoreRoute,
  accountPath,
  accountRootPath,
  bagPath,
  checkoutPath,
  collectionIndexPath,
  isStoreRoute,
  productPath,
  storePath,
  thanksPath,
  toInternalPath,
  toPublicPath,
  trackPath,
} from "./store-paths";
import { SUPPORTED_LANGUAGES } from "./types";

const URLS = {
  pt: {
    bag: "/pt/sacola",
    checkout: "/pt/pagamento",
    thanks: "/pt/obrigado",
    track: "/pt/acompanhar",
    account: "/pt/conta",
    collection: "/pt/colecao",
  },
  en: {
    bag: "/en/bag",
    checkout: "/en/checkout",
    thanks: "/en/thanks",
    track: "/en/track",
    account: "/en/account",
    collection: "/en/collection",
  },
  es: {
    bag: "/es/bolsa",
    checkout: "/es/pago",
    thanks: "/es/gracias",
    track: "/es/seguimiento",
    account: "/es/cuenta",
    collection: "/es/coleccion",
  },
} as const;

describe("store paths", () => {
  it.each(SUPPORTED_LANGUAGES)("builds the public urls for %s", (language) => {
    expect(bagPath(language)).toBe(URLS[language].bag);
    expect(checkoutPath(language)).toBe(URLS[language].checkout);
    expect(thanksPath(language)).toBe(URLS[language].thanks);
    expect(trackPath(language)).toBe(URLS[language].track);
    expect(accountRootPath(language)).toBe(URLS[language].account);
    expect(collectionIndexPath(language)).toBe(URLS[language].collection);
    expect(productPath(language, "abc")).toBe(`/${language}/print/abc`);
  });

  it("localizes the account children", () => {
    expect(accountPath("pt", AccountRoute.SignIn)).toBe("/pt/conta/entrar");
    expect(accountPath("en", AccountRoute.SignIn)).toBe("/en/account/sign-in");
    expect(accountPath("es", AccountRoute.SignIn)).toBe("/es/cuenta/entrar");
    expect(accountPath("pt", AccountRoute.SignUp)).toBe("/pt/conta/criar");
    expect(accountPath("es", AccountRoute.SignUp)).toBe("/es/cuenta/crear");
    expect(accountPath("pt", AccountRoute.ForgotPassword)).toBe("/pt/conta/recuperar");
    expect(accountPath("es", AccountRoute.ResetPassword)).toBe("/es/cuenta/restablecer");
    expect(accountPath("pt", AccountRoute.Settings, AccountRoute.Sessions)).toBe(
      "/pt/conta/definicoes/sessoes",
    );
  });
});

describe("path rewrite", () => {
  const routes = Object.values(StoreRoute);
  const children = Object.values(AccountRoute);

  it.each(SUPPORTED_LANGUAGES)("round-trips every store route for %s", (language) => {
    for (const route of routes) {
      const publicPath = storePath(language, route);
      const internal = toInternalPath(publicPath);
      expect(internal).toBe(`/${language}/${route}`);
      expect(toPublicPath(internal)).toBe(publicPath);
    }
  });

  it.each(SUPPORTED_LANGUAGES)("round-trips every account child for %s", (language) => {
    for (const child of children) {
      const publicPath = accountPath(language, child);
      const internal = toInternalPath(publicPath);
      expect(internal).toBe(`/${language}/account/${child}`);
      expect(toPublicPath(internal)).toBe(publicPath);
    }
  });

  it.each(SUPPORTED_LANGUAGES)("keeps unique segments for %s", (language) => {
    const store = routes.map((route) => storePath(language, route));
    const account = children.map((child) => accountPath(language, child));
    expect(new Set(store).size).toBe(store.length);
    expect(new Set(account).size).toBe(account.length);
  });

  it("matches the documented account children for every language", () => {
    const expected: Record<AccountRoute, readonly [string, string, string]> = {
      [AccountRoute.SignIn]: ["entrar", "sign-in", "entrar"],
      [AccountRoute.Code]: ["codigo", "code", "codigo"],
      [AccountRoute.Password]: ["palavra-passe", "password", "contrasena"],
      [AccountRoute.SignUp]: ["criar", "sign-up", "crear"],
      [AccountRoute.ForgotPassword]: ["recuperar", "forgot-password", "recuperar"],
      [AccountRoute.ResetPassword]: ["redefinir", "reset-password", "restablecer"],
      [AccountRoute.Link]: ["ligar", "link", "vincular"],
      [AccountRoute.Addresses]: ["moradas", "addresses", "direcciones"],
      [AccountRoute.Favorites]: ["favoritos", "favorites", "favoritos"],
      [AccountRoute.Orders]: ["pedidos", "orders", "pedidos"],
      [AccountRoute.Settings]: ["definicoes", "settings", "ajustes"],
      [AccountRoute.Email]: ["email", "email", "correo"],
      [AccountRoute.Delete]: ["eliminar", "delete", "eliminar"],
      [AccountRoute.Sessions]: ["sessoes", "sessions", "sesiones"],
      [AccountRoute.Support]: ["apoio", "support", "soporte"],
      [AccountRoute.New]: ["novo", "new", "nuevo"],
    };
    const roots = { pt: "conta", en: "account", es: "cuenta" } as const;
    for (const child of children) {
      expect(accountPath("pt", child)).toBe(`/pt/${roots.pt}/${expected[child][0]}`);
      expect(accountPath("en", child)).toBe(`/en/${roots.en}/${expected[child][1]}`);
      expect(accountPath("es", child)).toBe(`/es/${roots.es}/${expected[child][2]}`);
    }
  });

  it("marks every wrong-language store segment as not found", () => {
    expect(toInternalPath("/pt/checkout")).toBe("/pt/-/checkout");
    expect(toInternalPath("/en/pagamento")).toBe("/en/pagamento");
    expect(toInternalPath("/es/bag")).toBe("/es/-/bag");
    expect(toInternalPath("/es/conta")).toBe("/es/conta");
    expect(toInternalPath("/es/cuenta/sign-in")).toBe("/es/-/cuenta/sign-in");
  });

  it("keeps nested and dynamic segments", () => {
    expect(toInternalPath("/pt/conta/pedidos/MP-1")).toBe("/pt/account/orders/MP-1");
    expect(toPublicPath("/pt/account/orders/MP-1")).toBe("/pt/conta/pedidos/MP-1");
    expect(toInternalPath("/es/cuenta/soporte/12")).toBe("/es/account/support/12");
    expect(toInternalPath("/pt/conta/apoio/novo")).toBe("/pt/account/support/new");
    expect(toPublicPath("/en/account/sign-in/code")).toBe("/en/account/sign-in/code");
    expect(toInternalPath("/pt/conta/entrar/codigo")).toBe("/pt/account/sign-in/code");
    expect(toInternalPath("/pt/print/abc")).toBe("/pt/product/abc");
    expect(toInternalPath("/pt/colecao/verao")).toBe("/pt/collection/verao");
  });

  it("leaves unrelated paths untouched", () => {
    expect(toInternalPath("/")).toBe("/");
    expect(toInternalPath("/sobre")).toBe("/sobre");
    expect(toInternalPath("/admin/pos")).toBe("/admin/pos");
    expect(toInternalPath("/pt")).toBe("/pt");
    expect(toInternalPath("/newsletter/confirm")).toBe("/newsletter/confirm");
    expect(toInternalPath("/account/google/callback")).toBe("/account/google/callback");
    expect(toPublicPath("/account/google/callback")).toBe("/account/google/callback");
  });

  it("does not resolve another language or the internal names", () => {
    expect(toInternalPath("/pt/bag")).toBe("/pt/-/bag");
    expect(toInternalPath("/pt/conta/sign-in")).toBe("/pt/-/conta/sign-in");
    expect(toInternalPath("/en/sacola")).toBe("/en/sacola");
  });

  it("detects the route of an internal pathname", () => {
    expect(isStoreRoute("/pt/checkout", StoreRoute.Checkout)).toBe(true);
    expect(isStoreRoute("/pt/bag", StoreRoute.Checkout)).toBe(false);
    expect(isStoreRoute("/pagamento", StoreRoute.Checkout)).toBe(false);
  });
});

describe("wrong-language urls", () => {
  it("round-trips the not found marker so the url is not canonicalized", () => {
    expect(toPublicPath(toInternalPath("/pt/bag"))).toBe("/pt/bag");
    expect(toPublicPath(toInternalPath("/pt/conta/sign-in"))).toBe("/pt/conta/sign-in");
  });
});

import { describe, expect, it } from "vitest";
import { buildHead, cleanPath, resolvePublicPath } from "@/lib/shared/content/public-page";
import {
  SystemKey,
  type Language,
  type PublishedPage,
  type PublishedSite,
} from "@/lib/shared/content/types";

const BASE = "https://example.test";
const text = (value: string) => ({ pt: value, en: value, es: value });

const page = (
  id: string,
  systemKey: PublishedPage["systemKey"],
  paths: Record<Language, string>,
): PublishedPage => ({
  id,
  systemKey,
  parentId: null,
  slug: text(id),
  paths,
  title: text(id),
  seo: {},
  headerId: null,
  footerId: null,
  blocks: [],
});

const HOME = page("home", SystemKey.Home, text("/"));
const CATALOG = page("catalog", SystemKey.Catalog, {
  pt: "/colecao",
  en: "/collection",
  es: "/coleccion",
});
const ABOUT = page("about", null, { pt: "/sobre", en: "/about", es: "/acerca" });

type SiteOptions = { pages?: PublishedPage[]; active?: Language[] };

const site = (
  redirects: PublishedSite["redirects"] = [],
  inUrl = true,
  { pages = [HOME, CATALOG, ABOUT], active = ["pt", "en", "es"] }: SiteOptions = {},
): PublishedSite => ({
  number: 1,
  publishedAt: "2026-01-01T00:00:00.000Z",
  media: {},
  redirects,
  settings: {
    contacts: { whatsapp: "", email: "", siteUrl: "https://stale.example" },
    social: { instagram: "", pinterest: "", tiktok: "" },
    languages: { active, fallback: "pt", inUrl },
    seo_defaults: { title: text(""), description: text(""), ogImage: null },
    message_templates: { generic: text(""), custom: text(""), perPrint: text("") },
    announcement: { enabled: false, text: text(""), startsOn: null, endsOn: null },
  },
  menus: [],
  layouts: [],
  pages,
  fairs: [],
  showcase: { collections: [], products: [] },
});

describe("resolvePublicPath redirects", () => {
  it("sends an unprefixed page path to the visitor language with a 302", () => {
    expect(resolvePublicPath(site(), "/sobre", "en")).toEqual({
      status: "redirect",
      to: "/en/about",
      code: 302,
    });
  });

  it("falls back to the default language when the visitor language is unknown", () => {
    expect(resolvePublicPath(site(), "/sobre", null)).toEqual({
      status: "redirect",
      to: "/pt/sobre",
      code: 302,
    });
  });

  it("sends the root to the visitor language home with a 302", () => {
    expect(resolvePublicPath(site(), "/", "es")).toEqual({
      status: "redirect",
      to: "/es",
      code: 302,
    });
  });

  it("keeps the 302 for the unprefixed root whatever the visitor language", () => {
    for (const lang of ["pt", "en", "es"] as const) {
      const result = resolvePublicPath(site(), "/", lang);
      expect(result).toMatchObject({ status: "redirect", code: 302 });
    }
  });

  it("keeps the 302 for the home when the language is not in the url", () => {
    const moved = page("home", SystemKey.Home, { pt: "/inicio", en: "/home", es: "/inicio-es" });
    const result = resolvePublicPath(site([], false, { pages: [moved] }), "/", "en");
    expect(result).toMatchObject({ status: "redirect", code: 302 });
  });

  it("moves the legacy catalog path with a 302 since the target depends on the visitor language", () => {
    expect(resolvePublicPath(site(), "/catalog", "en")).toEqual({
      status: "redirect",
      to: "/en/collection",
      code: 302,
    });
  });

  it("redirects a path in the wrong language prefix with a 301", () => {
    expect(resolvePublicPath(site(), "/pt/about", "en")).toEqual({
      status: "redirect",
      to: "/pt/sobre",
      code: 301,
    });
  });

  it("respects the status of an admin redirect", () => {
    const redirects: PublishedSite["redirects"] = [
      { from: "/old-permanent", to: "/sobre", status: 301 },
      { from: "/old-temporary", to: "/sobre", status: 302 },
    ];
    expect(resolvePublicPath(site(redirects), "/pt/old-permanent")).toEqual({
      status: "redirect",
      to: "/pt/sobre",
      code: 301,
    });
    expect(resolvePublicPath(site(redirects), "/pt/old-temporary")).toEqual({
      status: "redirect",
      to: "/pt/sobre",
      code: 302,
    });
  });

  it("keeps an admin redirect target as is when it is not a page", () => {
    const redirects: PublishedSite["redirects"] = [{ from: "/old", to: "/external", status: 301 }];
    expect(resolvePublicPath(site(redirects), "/pt/old")).toEqual({
      status: "redirect",
      to: "/external",
      code: 301,
    });
  });

  it("returns notFound for an unknown path", () => {
    expect(resolvePublicPath(site(), "/pt/nada", "pt")).toEqual({ status: "notFound" });
  });
});

describe("resolvePublicPath pages", () => {
  const ALL = ["pt", "en", "es"];

  it("resolves a prefixed page with language, alternates and head", () => {
    const result = resolvePublicPath(site(), "/pt/sobre", "en", BASE);
    expect(result).toMatchObject({
      status: "page",
      language: "pt",
      active: ALL,
      alternates: { pt: "/pt/sobre", en: "/en/about", es: "/es/acerca" },
      head: { canonical: "https://example.test/pt/sobre", noindex: false },
    });
  });

  it("resolves the home through its bare language prefix", () => {
    const result = resolvePublicPath(site(), "/pt");
    expect(result).toMatchObject({
      status: "page",
      language: "pt",
      alternates: { pt: "/pt", en: "/en", es: "/es" },
    });
  });

  it("resolves a page in another language", () => {
    expect(resolvePublicPath(site(), "/en/about", null, BASE)).toMatchObject({
      status: "page",
      language: "en",
      head: { canonical: "https://example.test/en/about" },
    });
  });

  it("adds hreflang alternates and x-default to the English alternate", () => {
    const result = resolvePublicPath(site(), "/en/about", null, BASE);
    if (result.status !== "page") throw new Error("expected a page");
    expect(result.head.alternates).toEqual([
      { hreflang: "pt", href: "https://example.test/pt/sobre" },
      { hreflang: "en", href: "https://example.test/en/about" },
      { hreflang: "es", href: "https://example.test/es/acerca" },
      { hreflang: "x-default", href: "https://example.test/en/about" },
    ]);
  });

  it("points x-default to the first emitted alternate when en is not active", () => {
    const result = resolvePublicPath(
      site([], true, { active: ["pt", "es"] }),
      "/pt/sobre",
      null,
      BASE,
    );
    if (result.status !== "page") throw new Error("expected a page");
    expect(result.head.alternates).toEqual([
      { hreflang: "pt", href: "https://example.test/pt/sobre" },
      { hreflang: "es", href: "https://example.test/es/acerca" },
      { hreflang: "x-default", href: "https://example.test/pt/sobre" },
    ]);
  });

  it("uses the given base for the canonical and ignores contacts.siteUrl", () => {
    const result = resolvePublicPath(site(), "/pt/sobre", null, "https://base.test/");
    if (result.status !== "page") throw new Error("expected a page");
    expect(result.head.canonical).toBe("https://base.test/pt/sobre");
  });

  it("resolves a page without language when the language is not in the url", () => {
    const result = resolvePublicPath(site([], false), "/sobre", null, BASE);
    expect(result).toMatchObject({
      status: "page",
      language: null,
      alternates: null,
      head: { canonical: "https://example.test/sobre", alternates: [] },
    });
  });

  it("matches any language path when the language is not in the url", () => {
    expect(resolvePublicPath(site([], false), "/about", null, BASE)).toMatchObject({
      status: "page",
      language: null,
    });
  });

  it("serves the home at the root when the language is not in the url", () => {
    expect(resolvePublicPath(site([], false), "/")).toMatchObject({ status: "page" });
  });
});

describe("resolvePublicPath path normalization", () => {
  it.each([
    ["trailing slash", "/pt/sobre/"],
    ["duplicate slashes", "//pt//sobre"],
    ["query string", "/pt/sobre?utm=1"],
    ["hash", "/pt/sobre#top"],
    ["encoded characters", "/pt/so%62re"],
  ])("resolves a path with %s", (_label, requested) => {
    expect(resolvePublicPath(site(), requested)).toMatchObject({ status: "page", language: "pt" });
  });

  it("keeps the raw path when decodeURI fails and does not match a page", () => {
    expect(resolvePublicPath(site(), "/pt/sobre%E0%A4%A")).toEqual({ status: "notFound" });
  });

  it("normalizes with cleanPath", () => {
    expect(cleanPath("")).toBe("/");
    expect(cleanPath("sobre")).toBe("/sobre");
    expect(cleanPath("///")).toBe("/");
    expect(cleanPath("/a//b/?x#y")).toBe("/a/b");
    expect(cleanPath("/%E0%A4%A")).toBe("/%E0%A4%A");
  });
});

describe("resolvePublicPath languages", () => {
  const partial = { active: ["pt", "en"] as Language[] };

  it("does not treat an inactive language prefix as a language", () => {
    expect(resolvePublicPath(site([], true, partial), "/es/acerca")).toEqual({
      status: "notFound",
    });
    expect(resolvePublicPath(site([], true, partial), "/es")).toEqual({ status: "notFound" });
  });

  it("falls back to the default language when the preferred one is not active", () => {
    expect(resolvePublicPath(site([], true, partial), "/sobre", "es")).toEqual({
      status: "redirect",
      to: "/pt/sobre",
      code: 302,
    });
  });

  it("limits alternates to the active languages", () => {
    const result = resolvePublicPath(site([], true, partial), "/pt/sobre");
    expect(result).toMatchObject({
      status: "page",
      active: ["pt", "en"],
      alternates: { pt: "/pt/sobre", en: "/en/about" },
    });
  });
});

describe("resolvePublicPath system pages", () => {
  const INICIO = page("home", SystemKey.Home, { pt: "/inicio", en: "/start", es: "/inicio" });

  it("redirects the root to the home when no page owns it and the language is not in the url", () => {
    expect(resolvePublicPath(site([], false, { pages: [INICIO, ABOUT] }), "/")).toEqual({
      status: "redirect",
      to: "/inicio",
      code: 302,
    });
  });

  it("redirects the language root to the localized home with a 301", () => {
    expect(resolvePublicPath(site([], true, { pages: [INICIO, ABOUT] }), "/en", "pt")).toEqual({
      status: "redirect",
      to: "/en/start",
      code: 301,
    });
  });

  it("returns notFound for the legacy catalog path when there is no catalog page", () => {
    expect(resolvePublicPath(site([], true, { pages: [HOME, ABOUT] }), "/pt/catalog")).toEqual({
      status: "notFound",
    });
  });

  it("moves the legacy catalog path without language to the catalog when not in the url", () => {
    expect(resolvePublicPath(site([], false), "/catalog")).toEqual({
      status: "redirect",
      to: "/colecao",
      code: 302,
    });
  });
});

describe("buildHead title", () => {
  const titled = (seoTitle: string, name: string, defaultTitle = ""): string => {
    const base = site();
    const withDefaults: PublishedSite = {
      ...base,
      settings: {
        ...base.settings,
        seo_defaults: { ...base.settings.seo_defaults, title: text(defaultTitle) },
      },
    };
    const target: PublishedPage = {
      ...ABOUT,
      title: text(name),
      seo: { title: text(seoTitle) },
    };
    return buildHead(withDefaults, target, "pt", null, BASE).title;
  };

  it("appends the page name with the pipe suffix", () => {
    expect(titled("", "Sobre")).toBe("Sobre | Memoria Print");
  });

  it("keeps the own title without a suffix", () => {
    expect(titled("Titulo proprio", "Sobre")).toBe("Titulo proprio");
  });

  it("uses the default title when there is no name", () => {
    expect(titled("", "", "Padrao")).toBe("Padrao");
  });

  it("never uses the middle dot separator", () => {
    expect(titled("", "Sobre")).not.toContain("\u00b7");
  });
});

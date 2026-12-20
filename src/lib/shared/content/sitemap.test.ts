import { describe, expect, it } from "vitest";
import { buildRobots, buildSitemap } from "@/lib/shared/content/sitemap";
import type { Language, PublishedPage, PublishedSite } from "@/lib/shared/content/types";

const SITE_URL = "https://example.test";
const NOINDEX_PATH = "/privado";
const INDEXED_PATH = "/sobre";

const text = (value: string) => ({ pt: value, en: value, es: value });

const page = (id: string, paths: Record<Language, string>, noindex: boolean): PublishedPage => ({
  id,
  systemKey: null,
  parentId: null,
  slug: text(id),
  paths,
  title: text(id),
  seo: { noindex },
  headerId: null,
  footerId: null,
  blocks: [],
});

type LanguageSettings = PublishedSite["settings"]["languages"];

const site = (
  pages: PublishedPage[],
  languages: LanguageSettings = { active: ["pt"], fallback: "pt", inUrl: false },
): PublishedSite => ({
  number: 1,
  publishedAt: "2026-01-01T00:00:00.000Z",
  media: {},
  redirects: [],
  settings: {
    contacts: { whatsapp: "", email: "", siteUrl: "https://stale.example" },
    social: { instagram: "", pinterest: "", tiktok: "" },
    languages,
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

const INDEXED = page("a", text(INDEXED_PATH), false);
const NOINDEX = page("b", text(NOINDEX_PATH), true);

describe("buildRobots", () => {
  const output = buildRobots(`${SITE_URL}/`);

  it("emits exactly the expected robots.txt", () => {
    expect(output).toEqual(
      [
        "User-agent: *",
        "Allow: /",
        "Disallow: /admin",
        "Disallow: /s/",
        "Disallow: /o/",
        "",
        `Sitemap: ${SITE_URL}/sitemap.xml`,
        "",
      ].join("\n"),
    );
  });

  it("never mentions noindex or indexed page paths so crawlers can read the tag", () => {
    expect(output).not.toContain(NOINDEX_PATH);
    expect(output).not.toContain(INDEXED_PATH);
  });
});

describe("buildSitemap", () => {
  it("excludes noindex pages and keeps indexed ones", () => {
    const xml = buildSitemap(site([INDEXED, NOINDEX]), SITE_URL);
    expect(xml).toContain(`<loc>${SITE_URL}${INDEXED_PATH}</loc>`);
    expect(xml).not.toContain(NOINDEX_PATH);
  });

  it("builds urls without a double slash when siteUrl ends with a slash", () => {
    const xml = buildSitemap(site([INDEXED]), `${SITE_URL}///`);
    expect(xml).toContain(`<loc>${SITE_URL}${INDEXED_PATH}</loc>`);
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1] ?? "");
    expect(locs.length).toBeGreaterThan(0);
    for (const loc of locs) expect(loc.replace("https://", "")).not.toContain("//");
  });

  it("omits hreflang and the xhtml namespace when the language is not in the url", () => {
    const xml = buildSitemap(site([INDEXED]), SITE_URL);
    expect(xml).not.toContain("hreflang");
    expect(xml).not.toContain("xmlns:xhtml");
  });

  it("ignores the stored contacts.siteUrl and uses the given base", () => {
    const xml = buildSitemap(site([INDEXED]), SITE_URL);
    expect(xml).not.toContain("stale.example");
    expect(buildRobots(SITE_URL)).not.toContain("stale.example");
  });

  it("emits one entry per active language with hreflang alternates and x-default to en", () => {
    const about = page("about", { pt: "/sobre", en: "/about", es: "/acerca" }, false);
    const xml = buildSitemap(
      site([about, NOINDEX], { active: ["pt", "en"], fallback: "pt", inUrl: true }),
      SITE_URL,
    );

    expect(xml).toContain("xmlns:xhtml");
    expect(xml).toContain(`<loc>${SITE_URL}/pt/sobre</loc>`);
    expect(xml).toContain(`<loc>${SITE_URL}/en/about</loc>`);
    expect(xml).not.toContain("/es/");
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml).toContain(`hreflang="pt" href="${SITE_URL}/pt/sobre"`);
    expect(xml).toContain(`hreflang="en" href="${SITE_URL}/en/about"`);
    expect(xml).toContain(`hreflang="x-default" href="${SITE_URL}/en/about"`);
    expect(xml).not.toContain(`hreflang="x-default" href="${SITE_URL}/pt/sobre"`);
    expect(xml).not.toContain(NOINDEX_PATH);
  });

  it("points x-default to the first emitted alternate when en is not active", () => {
    const about = page("about", { pt: "/sobre", en: "/about", es: "/acerca" }, false);
    const xml = buildSitemap(
      site([about], { active: ["pt", "es"], fallback: "pt", inUrl: true }),
      SITE_URL,
    );
    expect(xml).toContain(`hreflang="x-default" href="${SITE_URL}/pt/sobre"`);
    expect(xml).not.toContain("/en/");
  });

  it("maps the home path to the bare language prefix", () => {
    const home = page("home", text("/"), false);
    const xml = buildSitemap(
      site([home], { active: ["pt", "en"], fallback: "pt", inUrl: true }),
      SITE_URL,
    );
    expect(xml).toContain(`<loc>${SITE_URL}/pt</loc>`);
    expect(xml).toContain(`<loc>${SITE_URL}/en</loc>`);
  });
});

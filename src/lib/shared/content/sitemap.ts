import { withXDefault } from "@/lib/shared/hreflang";
import { blockImages } from "./blocks";
import type { Language, PublishedPage, PublishedSite } from "./types";

const MAX_IMAGES = 1000;

export const escapeXml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const TRAILING_SLASHES = /\/+$/;

export function buildSitemap(site: PublishedSite, siteBase: string): string {
  const base = siteBase.replace(TRAILING_SLASHES, "");
  const lastmod = site.publishedAt.slice(0, 10);
  const imageUrl = (versionId: string | undefined) =>
    versionId ? site.media[versionId]?.large : undefined;
  const languages: Language[] = site.settings.languages.inUrl ? site.settings.languages.active : [];

  const showcaseImages = [
    ...site.showcase.collections.map((collection) => imageUrl(collection.cover?.versionId)),
    ...site.showcase.products.map((product) => imageUrl(product.image?.versionId)),
  ];

  const imagesOf = (page: PublishedPage) => [
    ...page.blocks.flatMap((block) => blockImages(block.component, block.content).map(imageUrl)),
    ...(page.blocks.some((block) => block.component === "catalogHeader") ? showcaseImages : []),
  ];

  const pathIn = (page: PublishedPage, lang: Language) => page.paths[lang] || page.paths.pt;
  const at = (lang: Language | null, path: string) =>
    `${base}${lang ? `/${lang}${path === "/" ? "" : path}` : path}`;

  const entry = (page: PublishedPage, lang: Language | null) => {
    const unique = [...new Set(imagesOf(page).filter((url): url is string => Boolean(url)))].slice(
      0,
      MAX_IMAGES,
    );
    return [
      "  <url>",
      `    <loc>${escapeXml(at(lang, pathIn(page, lang ?? "pt")))}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      ...(lang
        ? [
            ...withXDefault(
              languages.map((other) => ({
                hreflang: other,
                href: at(other, pathIn(page, other)),
              })),
            ).map(
              (link) =>
                `    <xhtml:link rel="alternate" hreflang="${link.hreflang}" href="${escapeXml(link.href)}"/>`,
            ),
          ]
        : []),
      ...unique.map(
        (url) => `    <image:image><image:loc>${escapeXml(url)}</image:loc></image:image>`,
      ),
      "  </url>",
    ].join("\n");
  };

  const indexed = site.pages.filter((page) => !(page.seo as { noindex?: boolean }).noindex);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"${languages.length > 0 ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ""}>`,
    ...indexed.flatMap((page) =>
      languages.length > 0 ? languages.map((lang) => entry(page, lang)) : [entry(page, null)],
    ),
    "</urlset>",
    "",
  ].join("\n");
}

export function buildRobots(siteBase: string): string {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /s/",
    "Disallow: /o/",
    "",
    `Sitemap: ${siteBase.replace(TRAILING_SLASHES, "")}/sitemap.xml`,
    "",
  ].join("\n");
}

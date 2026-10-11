import { blockImages } from "./blocks";
import type { PublishedSite } from "./types";

/** Google reads at most 1000 images per address. */
const MAX_IMAGES = 1000;

const escapeXml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const baseOf = (site: PublishedSite) => site.settings.contacts.siteUrl.replace(/\/+$/, "");

/**
 * sitemap.xml of a release (docs/cms-site.md, section 10.5): only what it publishes. The pages
 * with their public images (blocks of each page; covers and prints of the catalogue; the new
 * pages), dated by the publication. With the language in the address (languages › inUrl) each
 * page has one entry per active language, each pointing to the others (hreflang) and to the
 * address without language as `x-default`; otherwise a single entry per page.
 */
export function buildSitemap(site: PublishedSite): string {
  const base = baseOf(site);
  const lastmod = site.publishedAt.slice(0, 10);
  const imageUrl = (versionId: string | undefined) =>
    versionId ? site.media[versionId]?.large : undefined;
  const languages = site.settings.languages.inUrl ? site.settings.languages.active : [];

  const homeImages = (site.pages?.home.blocks ?? []).flatMap((block) =>
    blockImages(block.type, block.content).map(imageUrl),
  );
  const catalogImages = [
    ...site.showcase.collections.map((collection) => imageUrl(collection.cover?.versionId)),
    ...site.showcase.products.map((product) => imageUrl(product.image?.versionId)),
  ];

  const at = (lang: string | null, path: string) =>
    `${base}${lang ? `/${lang}${path === "/" ? "" : path}` : path}`;

  const entry = (path: string, images: (string | undefined)[], lang: string | null) => {
    const unique = [...new Set(images.filter((url): url is string => Boolean(url)))].slice(
      0,
      MAX_IMAGES,
    );
    return [
      "  <url>",
      `    <loc>${escapeXml(at(lang, path))}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      ...(lang
        ? [
            ...languages.map(
              (other) =>
                `    <xhtml:link rel="alternate" hreflang="${other}" href="${escapeXml(at(other, path))}"/>`,
            ),
            `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(at(null, path))}"/>`,
          ]
        : []),
      ...unique.map(
        (url) => `    <image:image><image:loc>${escapeXml(url)}</image:loc></image:image>`,
      ),
      "  </url>",
    ].join("\n");
  };
  const page = (path: string, images: (string | undefined)[]) =>
    languages.length > 0
      ? languages.map((lang) => entry(path, images, lang))
      : [entry(path, images, null)];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"${languages.length > 0 ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ""}>`,
    ...page("/", homeImages),
    ...page("/catalog", catalogImages),
    ...site.customPages.flatMap((custom) =>
      page(
        `/${custom.slug}`,
        custom.blocks.flatMap((block) => blockImages(block.type, block.content).map(imageUrl)),
      ),
    ),
    "</urlset>",
    "",
  ].join("\n");
}

/** robots.txt: the public pages open, the backoffice and private share links closed. */
export function buildRobots(site: PublishedSite): string {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /s/",
    "",
    `Sitemap: ${baseOf(site)}/sitemap.xml`,
    "",
  ].join("\n");
}

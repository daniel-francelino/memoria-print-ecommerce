import { SITE_URL } from "@/lib/shared/contact";

import { renderModelFromPublished, type RenderModel } from "./render-model";
import {
  SUPPORTED_LANGUAGES,
  type Language,
  type PublishedPage,
  type PublishedSite,
  type Translatable,
} from "./types";

/**
 * How the public site turns a requested address into a page of the published release
 * (docs/cms-dynamic-architecture.md, section 9). Pure: the same input always gives the same answer,
 * so the server function, the sitemap and the checks all agree on where each page lives.
 */

/** What goes in the `<head>` of a page, ready for the router. */
export type PublicHead = {
  title: string;
  description: string;
  image: string | null;
  canonical: string;
  noindex: boolean;
  /** `hreflang` → absolute address; present only when the language is part of the address. */
  alternates: { hreflang: string; href: string }[];
};

export type PublicPageData = {
  status: "page";
  model: RenderModel;
  /** The language the address asks for; null when it is the visitor's choice (language not in the address). */
  language: Language | null;
  /** The same page in each active language (addresses of the site), when the language is in the address. */
  alternates: Partial<Record<Language, string>> | null;
  /** Languages the language switcher offers. */
  active: Language[];
  head: PublicHead;
};

export type PublicPageResult =
  | PublicPageData
  | { status: "redirect"; to: string; code: 301 | 302 }
  | { status: "notFound" }
  /**
   * No release to serve: `none` when nothing was ever published, `error` when the release could not
   * be read and there is none in memory. The site has no content of its own to fall back on.
   */
  | { status: "unavailable"; reason: "none" | "error" };

/** An address without query, hash, repeated or trailing slashes: «/», «/sobre-nos/equipa». */
export function cleanPath(raw: string): string {
  let path = raw.split(/[?#]/)[0] ?? "";
  try {
    path = decodeURI(path);
  } catch {
    // keep the address as it came
  }
  path = path.replace(/\/{2,}/g, "/");
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "") || "/";
  return path;
}

const pathIn = (page: Pick<PublishedPage, "paths">, lang: Language) =>
  page.paths[lang] || page.paths.pt;

/**
 * The address of a page in a language: with the language in the address every language has its own
 * prefix (`/pt`, `/en/sobre`), the default one included; without it, the plain path.
 */
export function publicHref(path: string, lang: Language, languages: { inUrl: boolean }): string {
  if (!languages.inUrl) return path;
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

const pick = (text: Translatable | undefined, lang: Language) =>
  text?.[lang]?.trim() || text?.pt?.trim() || "";

const baseOf = (site: PublishedSite) =>
  (site.settings.contacts.siteUrl || SITE_URL).replace(/\/+$/, "");

export function buildHead(
  site: PublishedSite,
  page: PublishedPage,
  lang: Language,
  alternates: Partial<Record<Language, string>> | null,
): PublicHead {
  const defaults = site.settings.seo_defaults;
  const base = baseOf(site);
  const own = pick(page.seo.title, lang);
  const named = pick(page.title, lang);
  const title = own || (named ? `${named} · Memoria Print` : pick(defaults.title, lang));
  const imageId = page.seo.ogImage?.versionId ?? defaults.ogImage?.versionId;
  const languages = site.settings.languages;
  const localPath = alternates?.[lang] ?? pathIn(page, lang);

  return {
    title,
    description: pick(page.seo.description, lang) || pick(defaults.description, lang),
    image: (imageId ? site.media[imageId]?.large : null) ?? null,
    canonical: `${base}${localPath === "/" ? "/" : localPath}`,
    noindex: Boolean(page.seo.noindex),
    alternates: alternates
      ? [
          ...(Object.entries(alternates) as [Language, string][]).map(([hreflang, href]) => ({
            hreflang,
            href: `${base}${href}`,
          })),
          {
            hreflang: "x-default",
            href: `${base}${publicHref(pathIn(page, languages.fallback), languages.fallback, languages)}`,
          },
        ]
      : [],
  };
}

/**
 * Resolves a requested address against a release. `preferred` is the language the visitor asked
 * for (cookie or browser): with the language in the address, an address without one leads to it.
 */
export function resolvePublicPath(
  site: PublishedSite,
  requested: string,
  preferred: Language | null = null,
): PublicPageResult {
  const languages = site.settings.languages;
  const active = languages.active.length > 0 ? languages.active : [languages.fallback];
  const path = cleanPath(requested);
  const visitorLanguage = preferred && active.includes(preferred) ? preferred : languages.fallback;

  let language: Language | null = null;
  let rest = path;
  if (languages.inUrl) {
    const [, first = "", ...tail] = path.split("/");
    const prefix = SUPPORTED_LANGUAGES.find((code) => code === first);
    if (prefix && active.includes(prefix)) {
      language = prefix;
      rest = tail.length > 0 ? `/${tail.join("/")}` : "/";
    } else {
      // No language in the address: one address per language, so lead to the visitor one. It is a
      // temporary redirect, because where it leads depends on who asks.
      const page = site.pages.find((item) =>
        SUPPORTED_LANGUAGES.some((code) => pathIn(item, code) === path),
      );
      if (page) {
        return {
          status: "redirect",
          to: publicHref(pathIn(page, visitorLanguage), visitorLanguage, languages),
          code: 302,
        };
      }
    }
  }

  const exact = site.pages.find((page) =>
    language
      ? pathIn(page, language) === rest
      : SUPPORTED_LANGUAGES.some((code) => pathIn(page, code) === rest),
  );

  if (exact) {
    const alternates = languages.inUrl
      ? Object.fromEntries(
          active.map((code) => [code, publicHref(pathIn(exact, code), code, languages)]),
        )
      : null;
    const model = renderModelFromPublished(site, { pageId: exact.id });
    if (!model) return { status: "notFound" };
    return {
      status: "page",
      model,
      language,
      alternates,
      active,
      head: buildHead(site, exact, language ?? languages.fallback, alternates),
    };
  }

  // The slug of another language under this language's prefix: send to the right address.
  if (language) {
    const other = site.pages.find((page) =>
      SUPPORTED_LANGUAGES.some((code) => pathIn(page, code) === rest),
    );
    if (other) {
      return {
        status: "redirect",
        to: publicHref(pathIn(other, language), language, languages),
        code: 301,
      };
    }
  }

  const moved = site.redirects.find((item) => item.from === path || item.from === rest);
  if (moved) {
    // With the language in the address, go straight to the page in the visitor language instead
    // of through the redirect that adds it.
    const target = languages.inUrl
      ? site.pages.find((item) =>
          SUPPORTED_LANGUAGES.some((code) => pathIn(item, code) === moved.to),
        )
      : undefined;
    const to = target
      ? publicHref(
          pathIn(target, language ?? visitorLanguage),
          language ?? visitorLanguage,
          languages,
        )
      : moved.to;
    return { status: "redirect", to, code: moved.status };
  }

  // The home page was moved off «/»: the root leads to wherever it is now.
  if (rest === "/") {
    const home = site.pages.find((page) => page.systemKey === "home");
    if (home) {
      const lang = language ?? visitorLanguage;
      return {
        status: "redirect",
        to: publicHref(pathIn(home, lang), lang, languages),
        code: 302,
      };
    }
  }

  // The catalogue used to be /catalog: if its page has another address now, follow it.
  if (rest === "/catalog") {
    const catalog = site.pages.find((page) => page.systemKey === "catalog");
    if (catalog) {
      const lang = language ?? visitorLanguage;
      return {
        status: "redirect",
        to: publicHref(pathIn(catalog, lang), lang, languages),
        code: 301,
      };
    }
  }

  return { status: "notFound" };
}

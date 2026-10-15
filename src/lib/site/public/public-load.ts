import { notFound, redirect } from "@tanstack/react-router";

import type {
  PublicHead,
  PublicPageData,
  PublicPageResult,
} from "@/lib/shared/content/public-page";
import { getPublicPage } from "./public.functions";

/** What a public route draws: a page of the release, or the notice that there is none to serve. */
export type PublicRouteData = PublicPageData | Extract<PublicPageResult, { status: "unavailable" }>;

/**
 * Asks for the page of an address and follows the redirects the release defines; an address that
 * is no page is «not found». Used by the loaders of every public route, so `/` and the pages made
 * in the CMS (`/catalog` included) behave alike. The site has no content of its own.
 */
export async function loadPublicPage(pathname: string): Promise<PublicRouteData> {
  const result = await getPublicPage({ data: { pathname } });
  if (result.status === "redirect") {
    throw redirect({ href: result.to, statusCode: result.code });
  }
  if (result.status === "notFound") throw notFound();
  return result;
}

/** The `<head>` of a public route: the page's, or a closed one while there is no release. */
export function publicRouteHead(data: PublicRouteData | undefined) {
  if (!data) return {};
  if (data.status === "page") return publicHeadOf(data.head);
  return {
    meta: [{ title: "Memoria Print" }, { name: "robots", content: "noindex, nofollow" }],
  };
}

/** The `<head>` of a page of the release, in the shape the router takes. */
export function publicHeadOf(head: PublicHead) {
  const meta: Record<string, string>[] = [
    { title: head.title },
    { name: "description", content: head.description },
    { property: "og:title", content: head.title },
    { property: "og:description", content: head.description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: head.canonical },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  if (head.image) {
    meta.push(
      { property: "og:image", content: head.image },
      { name: "twitter:image", content: head.image },
    );
  }
  if (head.noindex) meta.push({ name: "robots", content: "noindex, nofollow" });
  return {
    meta,
    links: [
      { rel: "canonical", href: head.canonical },
      ...head.alternates.map((item) => ({
        rel: "alternate",
        hrefLang: item.hreflang,
        href: item.href,
      })),
    ],
  };
}

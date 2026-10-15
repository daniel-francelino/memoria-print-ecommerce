import { redirect } from "@tanstack/react-router";

import type { PublicHead, PublicPageResult } from "@/lib/shared/content/public-page";
import { getPublicPage } from "./public.functions";

/**
 * Asks for the page of an address and follows the redirects the release defines. Used by the
 * loaders of every public route, so `/`, `/catalog` and the pages made in the CMS behave alike.
 */
export async function loadPublicPage(pathname: string): Promise<PublicPageResult> {
  const result = await getPublicPage({ data: { pathname } });
  if (result.status === "redirect") {
    throw redirect({ href: result.to, statusCode: result.code });
  }
  return result;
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

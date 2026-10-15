import { createFileRoute, notFound } from "@tanstack/react-router";

import { PublicPageView } from "@/components/site/render/public-page";
import { SiteUnavailable } from "@/components/site/render/site-unavailable";
import { loadPublicPage, publicRouteHead } from "@/lib/site/public/public-load";

/**
 * Every address that no other route owns: the pages made in the CMS (`/catalog`, `/sobre-nos`,
 * `/en/about`…). Without a release the answer is the notice (503); without a matching page, 404.
 */
export const Route = createFileRoute("/(site)/$")({
  loader: async ({ params }) => {
    const pathname = `/${params._splat ?? ""}`;
    // The backoffice and the private links have their routes; an unknown one is not a page of the site.
    if (/^\/(admin|s|o)(\/|$)/.test(pathname)) throw notFound();
    return loadPublicPage(pathname);
  },
  head: ({ loaderData }) => publicRouteHead(loaderData),
  component: PublicPage,
});

function PublicPage() {
  const data = Route.useLoaderData();
  return data.status === "page" ? <PublicPageView page={data} /> : <SiteUnavailable />;
}

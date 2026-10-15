import { createFileRoute, notFound } from "@tanstack/react-router";

import { PublicPageView } from "@/components/site/render/public-page";
import { loadPublicPage, publicHeadOf } from "@/lib/site/public/public-load";

/**
 * Every address that no other route owns: the pages made in the CMS (`/sobre-nos`, `/en/about`…).
 * `/` and `/catalog` have routes of their own only to keep the content of the code while nothing is
 * published; here, without a release or a matching page, the answer is «not found».
 */
export const Route = createFileRoute("/(site)/$")({
  loader: async ({ params }) => {
    const pathname = `/${params._splat ?? ""}`;
    // The backoffice and the private links have their routes; an unknown one is not a page of the site.
    if (/^\/(admin|s|o)(\/|$)/.test(pathname)) throw notFound();
    const result = await loadPublicPage(pathname);
    if (result.status !== "page") throw notFound();
    return result;
  },
  head: ({ loaderData }) => (loaderData ? publicHeadOf(loaderData.head) : {}),
  component: PublicPage,
});

function PublicPage() {
  return <PublicPageView page={Route.useLoaderData()} />;
}

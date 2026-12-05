import { createFileRoute, notFound } from "@tanstack/react-router";
import { PublicPageView } from "@/components/site/render/public-page";
import { SiteUnavailable } from "@/components/site/render/site-unavailable";
import { loadPublicPage, publicRouteHead } from "@/lib/site/public/public-load";

export const Route = createFileRoute("/(site)/$")({
  loader: async ({ params }) => {
    const pathname = `/${params._splat ?? ""}`;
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

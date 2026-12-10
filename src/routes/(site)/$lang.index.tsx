import { createFileRoute } from "@tanstack/react-router";
import { PublicPageView } from "@/components/site/render/public-page";
import { SiteUnavailable } from "@/components/site/render/site-unavailable";
import { loadPublicPage, publicRouteHead } from "@/lib/site/public/public-load";

export const Route = createFileRoute("/(site)/$lang/")({
  loader: ({ params }) => loadPublicPage(`/${params.lang}`),
  head: ({ loaderData }) => publicRouteHead(loaderData),
  component: LocalizedHome,
});

function LocalizedHome() {
  const data = Route.useLoaderData();
  return data.status === "page" ? <PublicPageView page={data} /> : <SiteUnavailable />;
}

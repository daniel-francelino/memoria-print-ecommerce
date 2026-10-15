import { createFileRoute } from "@tanstack/react-router";
import { PublicPageView } from "@/components/site/render/public-page";
import { SiteUnavailable } from "@/components/site/render/site-unavailable";
import { loadPublicPage, publicRouteHead } from "@/lib/site/public/public-load";

export const Route = createFileRoute("/(site)/")({
  loader: () => loadPublicPage("/"),
  head: ({ loaderData }) => publicRouteHead(loaderData),
  component: Index,
});

function Index() {
  const data = Route.useLoaderData();
  return data.status === "page" ? <PublicPageView page={data} /> : <SiteUnavailable />;
}

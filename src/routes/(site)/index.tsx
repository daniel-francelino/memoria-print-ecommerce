import { createFileRoute } from "@tanstack/react-router";
import { PublicPageView } from "@/components/site/render/public-page";
import { SiteUnavailable } from "@/components/site/render/site-unavailable";
import { logError } from "@/lib/shared/logger";
import { loadPublicPage, publicRouteHead } from "@/lib/site/public/public-load";
import { prefetchStorefrontBlocks } from "@/lib/site/shop/catalog-queries";
import { getHomeJsonLd } from "@/lib/site/shop/seo.functions";
import { JSON_LD_TYPE } from "@/lib/site/shop/seo";

const homeJsonLd = async (): Promise<string[]> => {
  try {
    return await getHomeJsonLd();
  } catch (error) {
    logError("home json-ld unavailable", error);
    return [];
  }
};

export const Route = createFileRoute("/(site)/")({
  loader: async ({ context }) => {
    const data = await loadPublicPage("/");
    if (data.status !== "page") return { data, jsonLd: [] as string[] };
    const [jsonLd] = await Promise.all([
      homeJsonLd(),
      prefetchStorefrontBlocks(context.queryClient, data.model.page.blocks),
    ]);
    return { data, jsonLd };
  },
  head: ({ loaderData }) => ({
    ...publicRouteHead(loaderData?.data),
    scripts: (loaderData?.jsonLd ?? []).map((children) => ({ type: JSON_LD_TYPE, children })),
  }),
  component: Index,
});

function Index() {
  const { data } = Route.useLoaderData();
  return data.status === "page" ? <PublicPageView page={data} /> : <SiteUnavailable />;
}

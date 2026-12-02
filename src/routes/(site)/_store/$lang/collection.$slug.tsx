import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { CatalogView } from "@/components/site/shop/catalog-view";
import { isSupportedLanguage } from "@/lib/shared/language";
import { logError } from "@/lib/shared/logger";
import { isRefinedSearch, parseCatalogSearch } from "@/lib/site/shop/catalog-search";
import { prefetchOpenListing } from "@/lib/site/shop/catalog-queries";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { DEFAULT_SHOP_LANGUAGE } from "@/lib/site/shop/shop-texts";
import { buildShopHead } from "@/lib/site/shop/seo";
import { getCatalogSeo } from "@/lib/site/shop/seo.functions";

export const Route = createFileRoute("/(site)/_store/$lang/collection/$slug")({
  beforeLoad: ({ params }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
  },
  validateSearch: parseCatalogSearch,
  loaderDeps: ({ search }) => ({ page: search.page, refined: isRefinedSearch(search) }),
  loader: async ({ deps, params, context }) => {
    const [seo] = await Promise.all([
      getCatalogSeo({
        data: {
          language: isSupportedLanguage(params.lang) ? params.lang : DEFAULT_SHOP_LANGUAGE,
          slug: params.slug,
          page: deps.page,
          refined: deps.refined,
        },
      }).catch((error: unknown) => {
        logError("collection seo failed", error);
        return undefined;
      }),
      prefetchOpenListing(context.queryClient, {}),
    ]);
    if (seo?.collectionMissing) throw notFound();
    return seo;
  },
  head: ({ loaderData, matches }) => {
    const texts = shopTextsOf(matches).index;
    return buildShopHead(loaderData, { title: texts.title, description: texts.description });
  },
  component: CollectionPage,
});

function CollectionPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <CatalogView
      slug={slug}
      search={search}
      onSearchChange={(next) => navigate({ search: next, replace: true })}
    />
  );
}

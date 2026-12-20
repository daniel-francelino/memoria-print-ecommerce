import { createFileRoute, notFound, redirect, useNavigate } from "@tanstack/react-router";
import { CatalogView } from "@/components/site/shop/catalog-view";
import { isSupportedLanguage } from "@/lib/shared/language";
import { logError } from "@/lib/shared/logger";
import {
  decidePage,
  PAGE_FIRST,
  PAGE_INVALID,
  PageDecisionKind,
  pageCount,
  pageSearch,
} from "@/lib/site/shop/catalog-pagination";
import {
  CATALOG_PAGE_SIZE,
  isRefinedSearch,
  parseCatalogSearch,
  scopeItemCount,
} from "@/lib/site/shop/catalog-search";
import { prefetchOpenListing } from "@/lib/site/shop/catalog-queries";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { DEFAULT_SHOP_LANGUAGE } from "@/lib/site/shop/shop-texts";
import { buildShopHead } from "@/lib/site/shop/seo";
import { getCatalogSeo } from "@/lib/site/shop/seo.functions";

const REDIRECT_PERMANENT = 301;

export const Route = createFileRoute("/(site)/_store/$lang/collection/")({
  beforeLoad: ({ params, search }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
    if (search.page === PAGE_INVALID || search.page === PAGE_FIRST) {
      throw redirect({
        to: "/$lang/collection",
        params: { lang: params.lang },
        search: pageSearch(search, PAGE_FIRST),
        statusCode: REDIRECT_PERMANENT,
      });
    }
  },
  validateSearch: parseCatalogSearch,
  loaderDeps: ({ search }) => ({ page: search.page, refined: isRefinedSearch(search) }),
  loader: async ({ deps, params, context }) => {
    const [seo, listing] = await Promise.all([
      getCatalogSeo({
        data: {
          language: isSupportedLanguage(params.lang) ? params.lang : DEFAULT_SHOP_LANGUAGE,
          refined: deps.refined,
          page: deps.page,
        },
      }).catch((error: unknown) => {
        logError("catalog seo failed", error);
        return undefined;
      }),
      prefetchOpenListing(context.queryClient, {}),
    ]);
    const total = listing && !deps.refined ? scopeItemCount(listing, null) : null;
    const lastPage = total === null ? null : pageCount(total, CATALOG_PAGE_SIZE);
    const decision = decidePage(deps.page, lastPage ?? Number.POSITIVE_INFINITY);
    if (lastPage !== null && decision.kind === PageDecisionKind.Redirect) {
      throw redirect({
        to: "/$lang/collection",
        params: { lang: params.lang },
        search: pageSearch({}, decision.page),
        statusCode: REDIRECT_PERMANENT,
      });
    }
    return { seo, page: deps.page ?? PAGE_FIRST, lastPage };
  },
  head: ({ loaderData, matches }) => {
    const texts = shopTextsOf(matches).index;
    return buildShopHead(loaderData?.seo, { title: texts.title, description: texts.description });
  },
  component: ShopIndex,
});

function ShopIndex() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <CatalogView
      slug={null}
      search={search}
      onSearchChange={(next) => navigate({ search: next, replace: true })}
    />
  );
}

import { QueryClient, dehydrate, hydrate, type DehydratedState } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { QueryKey } from "@/lib/shared/query-keys";
import { routeTree } from "./routeTree.gen";

const SERVER_RENDERED_QUERIES: ReadonlySet<unknown> = new Set([
  QueryKey.ShopMarkets,
  QueryKey.ShopCatalog,
  QueryKey.ShopProduct,
]);

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    dehydrate: () => ({
      queryState: JSON.parse(
        JSON.stringify(
          dehydrate(queryClient, {
            shouldDehydrateQuery: (query) =>
              query.state.status === "success" && SERVER_RENDERED_QUERIES.has(query.queryKey[0]),
          }),
        ),
      ),
    }),
    hydrate: (dehydrated: { queryState: DehydratedState }) => {
      hydrate(queryClient, dehydrated.queryState);
    },
  });

  return router;
};

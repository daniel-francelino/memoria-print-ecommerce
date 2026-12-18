import { QueryClient, dehydrate, hydrate, type DehydratedState } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { toInternalPath, toPublicPath } from "@/lib/shared/content/store-paths";
import { QueryKey } from "@/lib/shared/query-keys";
import { routeTree } from "./routeTree.gen";
import type { startInstance } from "./start";

const SERVER_RENDERED_QUERIES: ReadonlySet<unknown> = new Set([
  QueryKey.ShopMarkets,
  QueryKey.ShopCatalog,
  QueryKey.ShopListing,
  QueryKey.ShopProduct,
]);

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    rewrite: {
      input: ({ url }) => {
        url.pathname = toInternalPath(url.pathname);
        return url;
      },
      output: ({ url }) => {
        url.pathname = toPublicPath(url.pathname);
        return url;
      },
    },
    defaultPreload: "intent",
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

declare module "@tanstack/react-start" {
  interface Register {
    ssr: true;
    router: Awaited<ReturnType<typeof getRouter>>;
    config: Awaited<ReturnType<typeof startInstance.getOptions>>;
  }
}

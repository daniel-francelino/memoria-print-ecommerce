import { skipToken, useQuery } from "@tanstack/react-query";
import { useMatches } from "@tanstack/react-router";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/shared/ui/breadcrumb";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import type { ProductShowcase } from "@/lib/site/shop/catalog-types";
import { useRender } from "@/hooks/site/render/use-render";
import { showcaseCollections } from "@/lib/shared/content/showcase-render";
import {
  bagPath,
  trackPath,
  collectionIndexPath,
  collectionPath,
} from "@/lib/site/shop/shop-paths";

const ROUTE_COLLECTION_INDEX = "/(site)/_store/$lang/collection/";
const ROUTE_COLLECTION = "/(site)/_store/$lang/collection/$slug";
const ROUTE_PRODUCT = "/(site)/_store/$lang/product/$productId";
const ROUTE_BAG = "/(site)/_store/$lang/bag";
const ROUTE_TRACK = "/(site)/_store/$lang/track";
const ROUTE_ACCOUNT_PREFIX = "/(site)/_store/$lang/account";

type Crumb = { label: string; href?: string };

export function ShopBreadcrumbs() {
  const { site } = useRender();
  const texts = useShopTexts();
  const language = useShopLanguage();
  const leaf = useMatches().at(-1);
  const productKey = (leaf?.params as Record<string, string | undefined> | undefined)?.[
    "productId"
  ];
  const unavailable = useQuery<ProductShowcase>({
    queryKey: [QueryKey.ShopProductShowcase, productKey],
    queryFn: skipToken,
  }).data;
  const routeId: string = leaf?.routeId ?? "";
  const params = (leaf?.params ?? {}) as Record<string, string | undefined>;

  const home: Crumb = { label: texts.nav.home, href: `/${language}` };
  const collections: Crumb = { label: texts.nav.collections, href: collectionIndexPath(language) };

  const trail = ((): Crumb[] | null => {
    if (routeId === ROUTE_COLLECTION_INDEX) return [home, { label: collections.label }];
    if (routeId === ROUTE_COLLECTION) {
      const entry = Object.values(site.collections).find((item) => item.slug === params["slug"]);
      return [home, collections, ...(entry ? [{ label: entry.name }] : [])];
    }
    if (routeId === ROUTE_PRODUCT) {
      const ref = params["productId"];
      const isRef = (id: string) =>
        id === ref || Object.values(site.links.productSlugs[id] ?? {}).includes(ref ?? "");
      const owner = showcaseCollections(site)?.find((collection) =>
        collection.prints.some((print) => isRef(print.id)),
      );
      const print = owner?.prints.find((item) => isRef(item.id));
      const name =
        print?.title[language] ?? (unavailable?.title[language] || unavailable?.title.pt);
      const parent = owner
        ? { name: owner.name, slug: owner.slug }
        : (unavailable?.collection ?? null);
      return [
        home,
        collections,
        ...(parent ? [{ label: parent.name, href: collectionPath(language, parent.slug) }] : []),
        ...(name ? [{ label: name }] : []),
      ];
    }
    if (routeId === ROUTE_BAG) return [home, { label: texts.nav.bag, href: bagPath(language) }];
    if (routeId === ROUTE_TRACK)
      return [home, { label: texts.track.title, href: trackPath(language) }];
    if (routeId.startsWith(ROUTE_ACCOUNT_PREFIX)) return [home, { label: texts.nav.account }];
    return null;
  })();

  if (!trail || trail.length < 2) return null;
  const last = trail.length - 1;

  return (
    <Breadcrumb className="mx-auto w-full max-w-6xl px-6 pt-4">
      <BreadcrumbList className="text-tinta-suave">
        {trail.map((crumb, index) => (
          <Fragment key={`${index}-${crumb.label}`}>
            {index > 0 ? <BreadcrumbSeparator /> : null}
            <BreadcrumbItem>
              {index === last || !crumb.href ? (
                <BreadcrumbPage className="text-tinta">{crumb.label}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink
                  href={crumb.href}
                  className="inline-flex min-h-9 items-center hover:text-terracota"
                >
                  {crumb.label}
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

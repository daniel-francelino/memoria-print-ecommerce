import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { pageLinks, pageSearch } from "@/lib/site/shop/catalog-pagination";
import type { CatalogSearch } from "@/lib/site/shop/catalog-search";

const pageClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const pageIdleClass = "border-borda bg-areia-clara text-tinta hover:border-tinta";
const pageCurrentClass = "border-terracota-escura bg-terracota-escura text-areia-clara";
const GAP_MARK = "\u2026";

function PageLink({
  slug,
  search,
  label,
  className,
  current,
  children,
}: {
  slug: string | null;
  search: CatalogSearch;
  label?: string;
  className: string;
  current?: boolean;
  children: ReactNode;
}) {
  const lang = useShopLanguage();
  const ariaCurrent = current ? "page" : undefined;
  if (slug) {
    return (
      <Link
        to="/$lang/collection/$slug"
        params={{ lang, slug }}
        search={search}
        activeOptions={{ exact: true }}
        aria-current={ariaCurrent}
        aria-label={label}
        className={className}
      >
        {children}
      </Link>
    );
  }
  return (
    <Link
      to="/$lang/collection"
      params={{ lang }}
      search={search}
      activeOptions={{ exact: true }}
      aria-current={ariaCurrent}
      aria-label={label}
      className={className}
    >
      {children}
    </Link>
  );
}

export function CatalogPagination({
  slug,
  search,
  current,
  last,
}: {
  slug: string | null;
  search: CatalogSearch;
  current: number;
  last: number;
}) {
  const texts = useShopTexts();
  if (last <= 1) return null;
  return (
    <nav aria-label={texts.catalog.paginationLabel}>
      <ul className="flex flex-wrap items-center justify-center gap-2">
        {current > 1 ? (
          <li>
            <PageLink
              slug={slug}
              search={pageSearch(search, current - 1)}
              className={cn(pageClass, pageIdleClass)}
            >
              {texts.catalog.previousPage}
            </PageLink>
          </li>
        ) : null}
        {pageLinks(current, last).map((link) =>
          link.kind === "gap" ? (
            <li key={link.key} aria-hidden="true" className="px-1 text-tinta-suave">
              {GAP_MARK}
            </li>
          ) : (
            <li key={link.page}>
              <PageLink
                slug={slug}
                search={pageSearch(search, link.page)}
                label={texts.catalog.pageLabel(link.page)}
                current={link.page === current}
                className={cn(pageClass, link.page === current ? pageCurrentClass : pageIdleClass)}
              >
                {link.page}
              </PageLink>
            </li>
          ),
        )}
        {current < last ? (
          <li>
            <PageLink
              slug={slug}
              search={pageSearch(search, current + 1)}
              className={cn(pageClass, pageIdleClass)}
            >
              {texts.catalog.nextPage}
            </PageLink>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

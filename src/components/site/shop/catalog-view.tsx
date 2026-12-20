import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useViewEvent } from "@/components/site/consent/use-client-event";
import { ClientEvent } from "@/lib/shared/consent/consent-constants";
import { CatalogSkeleton } from "@/components/site/shop/catalog-skeleton";
import { ProductCard } from "@/components/site/shop/product-card";
import { ShopError } from "@/components/site/shop/shop-states";
import {
  shopControlClass,
  shopLinkClass,
  shopRadioClass,
} from "@/components/site/shop/shop-styles";
import { UnavailableCard } from "@/components/site/shop/unavailable-card";
import { useOpenListingState } from "@/components/site/shop/use-open-listing";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { useRender } from "@/hooks/site/render/use-render";
import { productRefFor } from "@/lib/shared/content/link";
import { cn } from "@/lib/shared/utils";
import {
  batchEntries,
  buildCatalogSearch,
  catalogEntryOf,
  CatalogSort,
  hasMoreEntries,
  refineEntries,
  remainingEntries,
  type CatalogEntry,
  type CatalogSearch,
  type CatalogSearchPatch,
} from "@/lib/site/shop/catalog-search";
import { CATALOG_SEARCH_MAX } from "@/lib/site/shop/catalog-types";

const SEARCH_DEBOUNCE_MS = 300;
const FIRST_BATCH = 1;
const SENTINEL_MARGIN = "800px 0px";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const chipClass =
  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const chipIdleClass = "border-borda bg-areia-clara text-tinta hover:border-tinta";
const chipActiveClass = "border-terracota-escura bg-terracota-escura text-areia-clara";

const isCatalogSort = (value: string): value is CatalogSort =>
  Object.values<string>(CatalogSort).includes(value);

function CatalogLink({
  target,
  search,
  className,
  current,
  children,
}: {
  target: string | null;
  search: CatalogSearch;
  className: string;
  current?: boolean;
  children: ReactNode;
}) {
  const lang = useShopLanguage();
  const ariaCurrent = current ? "page" : undefined;
  if (target) {
    return (
      <Link
        to="/$lang/collection/$slug"
        params={{ lang, slug: target }}
        search={search}
        aria-current={ariaCurrent}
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
      aria-current={ariaCurrent}
      className={className}
    >
      {children}
    </Link>
  );
}

function SearchField({ value, onCommit }: { value: string; onCommit: (query: string) => void }) {
  const texts = useShopTexts();
  const [draft, setDraft] = useState(value);
  const committed = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(onCommit);

  useEffect(() => {
    latest.current = onCommit;
  });

  useEffect(() => {
    if (value === committed.current) return;
    committed.current = value;
    setDraft(value);
  }, [value]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const change = (next: string) => {
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      committed.current = next.trim().slice(0, CATALOG_SEARCH_MAX);
      latest.current(next);
    }, SEARCH_DEBOUNCE_MS);
  };

  return (
    <label className="flex flex-col gap-1 text-sm text-tinta">
      {texts.catalog.searchLabel}
      <input
        type="search"
        name="q"
        value={draft}
        maxLength={CATALOG_SEARCH_MAX}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(event) => change(event.target.value)}
        className={shopControlClass}
      />
    </label>
  );
}

function CardOf({
  entry,
  currency,
  marketId,
}: {
  entry: CatalogEntry;
  currency: string;
  marketId: string;
}) {
  const { site } = useRender();
  const lang = useShopLanguage();
  const slug = productRefFor(site.links.productSlugs, entry.id, lang);
  if (!entry.buyable) {
    return <UnavailableCard slug={slug} name={entry.name} image={entry.image} />;
  }
  return (
    <ProductCard
      item={{
        id: entry.id,
        name: entry.name,
        slug,
        slugs: site.links.productSlugs[entry.id] ?? {},
        fromPriceCents: entry.buyable.fromPriceCents,
        previousPriceCents: entry.buyable.previousPriceCents,
        variantCount: entry.buyable.variantCount,
        image: entry.image,
      }}
      currency={currency}
      marketId={marketId}
    />
  );
}

function HiddenEntryLinks({ entries }: { entries: CatalogEntry[] }) {
  const { site } = useRender();
  const lang = useShopLanguage();
  return (
    <ul hidden>
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link
            to="/$lang/product/$productId"
            params={{ lang, productId: productRefFor(site.links.productSlugs, entry.id, lang) }}
            tabIndex={-1}
          >
            {entry.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const canAutoLoad = (): boolean =>
  typeof IntersectionObserver !== "undefined" && !window.matchMedia(REDUCED_MOTION_QUERY).matches;

function CatalogResults({
  entries,
  resetKey,
  currency,
  marketId,
}: {
  entries: CatalogEntry[];
  resetKey: string;
  currency: string;
  marketId: string;
}) {
  const texts = useShopTexts();
  const [reveal, setReveal] = useState({ key: resetKey, batches: FIRST_BATCH });
  const [auto, setAuto] = useState(false);
  const sentinel = useRef<HTMLDivElement | null>(null);
  const batches = reveal.key === resetKey ? reveal.batches : FIRST_BATCH;
  const more = hasMoreEntries(entries, batches);
  const visible = batchEntries(entries, batches);

  const showMore = useCallback(() => {
    setReveal((current) => ({
      key: resetKey,
      batches: (current.key === resetKey ? current.batches : FIRST_BATCH) + 1,
    }));
  }, [resetKey]);

  useEffect(() => {
    setAuto(canAutoLoad());
  }, []);

  useEffect(() => {
    const node = sentinel.current;
    if (!auto || !more || !node) return;
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) showMore();
      },
      { rootMargin: SENTINEL_MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [auto, more, batches, showMore]);

  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
        {visible.map((entry) => (
          <li key={entry.id}>
            <CardOf entry={entry} currency={currency} marketId={marketId} />
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {batches > FIRST_BATCH ? texts.catalog.showing(visible.length, entries.length) : ""}
      </p>
      {more ? <HiddenEntryLinks entries={remainingEntries(entries, batches)} /> : null}
      {more ? (
        <div ref={sentinel} className="flex flex-col items-center gap-3">
          <p className="text-sm text-tinta-suave">
            {texts.catalog.showing(visible.length, entries.length)}
          </p>
          <button type="button" onClick={showMore} className={cn(chipClass, chipIdleClass)}>
            {texts.catalog.showMore}
          </button>
        </div>
      ) : null}
    </>
  );
}

export function CatalogView({
  slug,
  search,
  onSearchChange,
}: {
  slug: string | null;
  search: CatalogSearch;
  onSearchChange: (search: CatalogSearch) => void;
}) {
  const texts = useShopTexts();
  const language = useShopLanguage();
  const { open, pending, failed, retry } = useOpenListingState({});
  const viewedCollectionId =
    open && slug ? open.listing.collections.find((item) => item.slug === slug)?.id : undefined;
  useViewEvent(ClientEvent.CollectionView, viewedCollectionId, viewedCollectionId !== undefined);

  const heading = (title: string, lead: string) => (
    <header className="flex max-w-2xl flex-col gap-2">
      <h1 className="font-display text-3xl text-tinta">{title}</h1>
      {lead ? <p className="text-tinta-suave">{lead}</p> : null}
    </header>
  );

  if (pending) {
    return (
      <div className="flex flex-col gap-8">
        {heading(texts.index.heading, texts.index.lead)}
        <CatalogSkeleton />
      </div>
    );
  }
  const collection =
    open && slug ? open.listing.collections.find((item) => item.slug === slug) : null;
  if (!open || failed || (slug && !collection)) {
    return (
      <div className="flex flex-col gap-8">
        {heading(texts.index.heading, texts.index.lead)}
        <ShopError message={texts.errors.catalog} onRetry={retry} />
      </div>
    );
  }

  const scoped = open.listing.items
    .filter((item) => !collection || item.collectionId === collection.id)
    .map((item) => catalogEntryOf(item, language));
  const refined = refineEntries(scoped, search);
  const resetKey = JSON.stringify([slug, search.q, search.sort, search.available]);
  const hasRefinement = Boolean(search.q || search.available);
  const description = collection
    ? collection.description[language].trim() || collection.description.pt.trim()
    : texts.index.lead;
  const populatedCollections = open.listing.collections.filter((item) =>
    open.listing.items.some((entry) => entry.collectionId === item.id),
  );
  const patch = (next: CatalogSearchPatch) =>
    onSearchChange(buildCatalogSearch({ ...search, ...next }));

  return (
    <div className="flex flex-col gap-8">
      {heading(collection ? collection.name : texts.index.heading, description)}
      {populatedCollections.length > 0 ? (
        <nav aria-label={texts.nav.collectionsLabel}>
          <ul className="flex flex-wrap gap-2">
            <li>
              <CatalogLink
                target={null}
                search={{}}
                current={!collection}
                className={cn(chipClass, collection ? chipIdleClass : chipActiveClass)}
              >
                {texts.catalog.allCollections}
              </CatalogLink>
            </li>
            {populatedCollections.map((item) => (
              <li key={item.id}>
                <CatalogLink
                  target={item.slug}
                  search={{}}
                  current={collection?.id === item.id}
                  className={cn(
                    chipClass,
                    collection?.id === item.id ? chipActiveClass : chipIdleClass,
                  )}
                >
                  {item.name}
                </CatalogLink>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {scoped.length === 0 ? (
        <div className="flex flex-col gap-2">
          <h2 className="font-display text-xl text-tinta">{texts.catalog.emptyTitle}</h2>
          <p className="text-sm text-tinta-suave">{texts.catalog.emptyLead}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-4 sm:grid sm:grid-cols-[1fr_18rem] sm:items-end">
            <SearchField
              value={search.q ?? ""}
              onCommit={(query) => patch({ q: query.trim() || undefined })}
            />
            <label className="flex flex-col gap-1 text-sm text-tinta">
              {texts.card.sortLabel}
              <select
                value={search.sort ?? CatalogSort.Featured}
                onChange={(event) => {
                  if (isCatalogSort(event.target.value)) patch({ sort: event.target.value });
                }}
                className={shopControlClass}
              >
                <option value={CatalogSort.Featured}>{texts.card.sortRelevance}</option>
                <option value={CatalogSort.PriceAsc}>{texts.card.sortPriceAsc}</option>
                <option value={CatalogSort.PriceDesc}>{texts.card.sortPriceDesc}</option>
              </select>
            </label>
            <label className="inline-flex min-h-11 items-center gap-3 text-sm text-tinta">
              <input
                type="checkbox"
                checked={Boolean(search.available)}
                onChange={(event) => patch({ available: event.target.checked })}
                className={shopRadioClass}
              />
              {texts.catalog.availableOnly}
            </label>
            <p role="status" className="text-sm text-tinta-suave sm:text-right">
              {texts.card.results(refined.length)}
            </p>
          </div>
          {refined.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              <h2 className="font-display text-xl text-tinta">{texts.catalog.noResultsTitle}</h2>
              <p className="text-sm text-tinta-suave">{texts.catalog.noResultsLead}</p>
              {hasRefinement ? (
                <button
                  type="button"
                  onClick={() => onSearchChange(buildCatalogSearch({}))}
                  className={shopLinkClass}
                >
                  {texts.catalog.clear}
                </button>
              ) : null}
            </div>
          ) : (
            <CatalogResults
              entries={refined}
              resetKey={resetKey}
              currency={open.currency}
              marketId={open.marketId}
            />
          )}
        </>
      )}
    </div>
  );
}

import { useShopOpen } from "@/components/site/shop/use-shop-offer";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { useRender } from "@/hooks/site/render/use-render";
import type { LinkKind } from "@/lib/shared/content/link";

const COLLECTION_LINK = "collection" satisfies LinkKind;

export function ShopCollectionsNav() {
  const { site, resolve } = useRender();
  const texts = useShopTexts();
  const open = useShopOpen();

  const menuHasCollections = Object.values(site.menus).some((items) =>
    items.some((item) => item.link?.kind === COLLECTION_LINK),
  );
  if (!open || menuHasCollections) return null;

  const entries = Object.entries(site.collections).flatMap(([id, collection]) => {
    const link = resolve({ kind: COLLECTION_LINK, collectionId: id });
    return link ? [{ id, name: collection.name, href: link.href }] : [];
  });
  if (entries.length === 0) return null;

  return (
    <nav aria-label={texts.nav.collectionsLabel} className="border-b border-borda/70">
      <ul className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto px-6 text-sm font-medium text-tinta-suave">
        <li className="shrink-0 pr-2 font-display text-base text-tinta">{texts.nav.collections}</li>
        {entries.map((entry) => (
          <li key={entry.id} className="shrink-0">
            <a
              href={entry.href}
              className="inline-flex min-h-11 items-center rounded-sm px-2 transition-colors hover:text-terracota focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {entry.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

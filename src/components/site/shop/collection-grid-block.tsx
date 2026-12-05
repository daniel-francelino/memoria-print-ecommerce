import { StorefrontSkeleton } from "@/components/site/shop/storefront-skeleton";
import { useOpenListingState } from "@/components/site/shop/use-open-listing";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { collectionPath } from "@/lib/shared/content/store-paths";

type GridTexts = { eyebrow: string; heading: string; text: string };

export function CollectionGridBlock({ texts }: { texts: GridTexts }) {
  const language = useShopLanguage();
  const { open, pending } = useOpenListingState({});
  if (pending) return <StorefrontSkeleton />;
  if (!open) return null;
  const withProducts = new Set(
    open.listing.items.filter((item) => item.buyable).map((item) => item.collectionId),
  );
  const collections = open.listing.collections.filter((collection) =>
    withProducts.has(collection.id),
  );
  if (collections.length === 0) return null;
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-12">
      <div className="mb-8 flex flex-col gap-2">
        {texts.eyebrow ? <p className="font-hand text-xl text-azul">{texts.eyebrow}</p> : null}
        <h2 className="font-display text-3xl text-tinta">{texts.heading}</h2>
        {texts.text ? <p className="max-w-2xl text-tinta-suave">{texts.text}</p> : null}
      </div>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {collections.map((collection) => (
          <li key={collection.id}>
            <a
              href={collectionPath(language, collection.slug)}
              className="flex flex-col gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {collection.cover ? (
                <img
                  src={collection.cover.url}
                  alt=""
                  width={collection.cover.width}
                  height={collection.cover.height}
                  loading="lazy"
                  className="aspect-[4/5] w-full rounded-md border border-borda object-cover"
                />
              ) : (
                <div className="aspect-[4/5] w-full rounded-md border border-borda bg-areia-escura" />
              )}
              <span className="font-display text-lg text-tinta">{collection.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

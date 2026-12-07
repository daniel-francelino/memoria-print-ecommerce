import { PackageX } from "lucide-react";
import { useMemo } from "react";
import { ShopError } from "@/components/site/shop/shop-states";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { useRender } from "@/hooks/site/render/use-render";
import { showcaseCollections } from "@/lib/shared/content/showcase-render";

export function UnavailableProduct({ productId }: { productId: string }) {
  const { site } = useRender();
  const texts = useShopTexts();
  const language = useShopLanguage();
  const print = useMemo(
    () =>
      showcaseCollections(site)
        ?.flatMap((collection) => collection.prints)
        .find((entry) => entry.id === productId),
    [site, productId],
  );
  if (!print) return <ShopError message={texts.status.item_unavailable} />;
  const name = print.title[language];
  return (
    <article className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <img
        src={print.image}
        alt={print.alt[language] || name}
        width={print.format.width}
        height={print.format.height}
        className="aspect-[4/5] w-full rounded-md border border-borda bg-areia-clara object-cover"
      />
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-3xl text-tinta md:text-4xl">{name}</h1>
        {print.text[language] ? (
          <p className="leading-relaxed text-tinta-suave">{print.text[language]}</p>
        ) : null}
        <button
          type="button"
          disabled
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-borda bg-areia-escura px-6 py-3 text-sm font-semibold text-tinta-suave disabled:cursor-not-allowed"
        >
          <PackageX className="size-4 shrink-0" aria-hidden />
          {texts.catalog.unavailable}
        </button>
        <div className="flex flex-col gap-1 border-t border-borda pt-4 text-sm text-tinta-suave">
          <p className="font-semibold text-tinta">{texts.pdp.shippingTitle}</p>
          <p>{texts.pdp.shippingBody}</p>
        </div>
      </div>
    </article>
  );
}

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
    <article className="grid gap-8 md:grid-cols-2">
      <img
        src={print.image}
        alt={print.alt[language] || name}
        width={print.format.width}
        height={print.format.height}
        className="aspect-[4/5] w-full rounded-md border border-borda bg-areia-clara object-cover opacity-60"
      />
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-3xl text-tinta">{name}</h1>
        <p className="flex items-center gap-1.5 text-lg font-semibold text-tinta-suave">
          <PackageX className="size-5 shrink-0" aria-hidden />
          {texts.catalog.unavailable}
        </p>
        {print.text[language] ? (
          <p className="leading-relaxed text-tinta-suave">{print.text[language]}</p>
        ) : null}
      </div>
    </article>
  );
}

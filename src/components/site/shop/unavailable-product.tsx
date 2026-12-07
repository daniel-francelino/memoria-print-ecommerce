import { useQueryClient } from "@tanstack/react-query";
import { PackageX } from "lucide-react";
import { useEffect } from "react";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import type { ProductShowcase } from "@/lib/site/shop/catalog-types";

const FALLBACK_RATIO = { width: 4, height: 5 };

export function UnavailableProduct({ showcase }: { showcase: ProductShowcase }) {
  const texts = useShopTexts();
  const language = useShopLanguage();
  const queryClient = useQueryClient();
  useEffect(() => {
    queryClient.setQueryData([QueryKey.ShopProductShowcase, showcase.id], showcase);
  }, [queryClient, showcase]);
  const name = showcase.title[language] || showcase.title.pt;
  const text = showcase.text[language] || showcase.text.pt;
  const image = showcase.image;
  return (
    <article className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      {image ? (
        <img
          src={image.url}
          alt={image.alt[language] || image.alt.pt || name}
          width={image.width}
          height={image.height}
          className="aspect-[4/5] w-full rounded-md border border-borda bg-areia-clara object-cover"
        />
      ) : (
        <div
          style={{ aspectRatio: `${FALLBACK_RATIO.width} / ${FALLBACK_RATIO.height}` }}
          className="w-full rounded-md border border-borda bg-areia-clara"
        />
      )}
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-3xl text-tinta md:text-4xl">{name}</h1>
        {text ? <p className="leading-relaxed text-tinta-suave">{text}</p> : null}
        <p role="status" className="text-sm text-terracota">
          {texts.status.item_unavailable}
        </p>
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

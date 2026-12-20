import { useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { PackageX } from "lucide-react";
import { useEffect, useId } from "react";
import { altOf } from "@/components/site/shop/image-source";
import { ProductDescription } from "@/components/site/shop/product-description";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ZoomableImage } from "@/components/site/shop/zoomable-image";
import { QueryKey } from "@/lib/shared/query-keys";
import type { ProductShowcase } from "@/lib/site/shop/catalog-types";

const FALLBACK_RATIO = { width: 4, height: 5 };

export function UnavailableProduct({ showcase }: { showcase: ProductShowcase }) {
  const texts = useShopTexts();
  const language = useShopLanguage();
  const queryClient = useQueryClient();
  const descriptionId = useId();
  const { productId: routeRef } = useParams({ strict: false });
  useEffect(() => {
    queryClient.setQueryData([QueryKey.ShopProductShowcase, showcase.id], showcase);
    if (routeRef) queryClient.setQueryData([QueryKey.ShopProductShowcase, routeRef], showcase);
  }, [queryClient, showcase, routeRef]);
  const name = showcase.title[language] || showcase.title.pt;
  const image = showcase.image;
  return (
    <article className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      {image ? (
        <ZoomableImage image={image} name={name}>
          <img
            src={image.url}
            alt={altOf(image, language, name)}
            width={image.width}
            height={image.height}
            className="aspect-[4/5] w-full rounded-md border border-borda bg-areia-clara object-cover"
          />
        </ZoomableImage>
      ) : (
        <div
          style={{ aspectRatio: `${FALLBACK_RATIO.width} / ${FALLBACK_RATIO.height}` }}
          className="w-full rounded-md border border-borda bg-areia-clara"
        />
      )}
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-3xl text-tinta md:text-4xl">{name}</h1>
        <ProductDescription description={showcase.description} />
        <button
          type="button"
          disabled
          aria-describedby={descriptionId}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-borda bg-areia-escura px-6 py-3 text-sm font-semibold text-tinta-suave disabled:cursor-not-allowed"
        >
          <PackageX className="size-4 shrink-0" aria-hidden />
          {texts.catalog.unavailable}
        </button>
        <p id={descriptionId} className="sr-only">
          {texts.status.item_unavailable}
        </p>
      </div>
    </article>
  );
}

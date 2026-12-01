import { ImageIcon } from "lucide-react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";

export function ProductPlaceholder() {
  const texts = useShopTexts();
  return (
    <div className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-md border border-borda bg-areia-escura text-tinta-suave">
      <ImageIcon className="size-8" aria-hidden />
      <span className="font-hand text-xl">{texts.product.noImage}</span>
    </div>
  );
}

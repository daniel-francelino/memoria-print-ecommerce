import type { ShopImage } from "@/lib/site/shop/catalog-types";

export const ImageSource = { Full: "full", Thumb: "thumb" } as const;
export type ImageSource = (typeof ImageSource)[keyof typeof ImageSource];

export const altOf = (image: ShopImage, language: keyof ShopImage["alt"], fallback: string) =>
  image.alt[language].trim() || fallback.trim() || image.alt.pt.trim();

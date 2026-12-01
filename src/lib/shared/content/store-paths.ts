import type { Language } from "./types";

export const BAG_PATH = "/sacola";
export const CHECKOUT_PATH = "/pagamento";
export const THANKS_PATH = "/obrigado";
export const TRACK_PATH = "/acompanhar";

export const COLLECTION_SEGMENT = "colecao";
export const PRODUCT_SEGMENT = "print";

export const collectionIndexPath = (language: Language) => `/${language}/${COLLECTION_SEGMENT}`;

export const collectionPath = (language: Language, slug: string) =>
  `${collectionIndexPath(language)}/${slug}`;

export const productPath = (language: Language, productId: string) =>
  `/${language}/${PRODUCT_SEGMENT}/${productId}`;

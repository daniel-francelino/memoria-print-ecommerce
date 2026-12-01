import { SUPPORTED_LANGUAGES, type Language } from "./types";

export const StoreRoute = {
  Bag: "bag",
  Checkout: "checkout",
  Thanks: "thanks",
  Track: "track",
  Collection: "collection",
  Product: "product",
} as const;
export type StoreRoute = (typeof StoreRoute)[keyof typeof StoreRoute];

type TransactionalRoute =
  | typeof StoreRoute.Bag
  | typeof StoreRoute.Checkout
  | typeof StoreRoute.Thanks
  | typeof StoreRoute.Track;
type CatalogRoute = typeof StoreRoute.Collection | typeof StoreRoute.Product;

const TRANSACTIONAL_SEGMENTS: Record<TransactionalRoute, string> = {
  [StoreRoute.Bag]: "sacola",
  [StoreRoute.Checkout]: "pagamento",
  [StoreRoute.Thanks]: "obrigado",
  [StoreRoute.Track]: "acompanhar",
};

const CATALOG_SEGMENTS: Record<Language, Record<CatalogRoute, string>> = {
  pt: { [StoreRoute.Collection]: "colecao", [StoreRoute.Product]: "print" },
  en: { [StoreRoute.Collection]: "collection", [StoreRoute.Product]: "print" },
  es: { [StoreRoute.Collection]: "coleccion", [StoreRoute.Product]: "print" },
};

const PATH_SEPARATOR = "/";

export const BAG_PATH = `/${TRANSACTIONAL_SEGMENTS[StoreRoute.Bag]}`;
export const CHECKOUT_PATH = `/${TRANSACTIONAL_SEGMENTS[StoreRoute.Checkout]}`;
export const THANKS_PATH = `/${TRANSACTIONAL_SEGMENTS[StoreRoute.Thanks]}`;
export const TRACK_PATH = `/${TRANSACTIONAL_SEGMENTS[StoreRoute.Track]}`;

export const collectionIndexPath = (language: Language) =>
  `/${language}/${CATALOG_SEGMENTS[language][StoreRoute.Collection]}`;

export const collectionPath = (language: Language, slug: string) =>
  `${collectionIndexPath(language)}/${slug}`;

export const productPath = (language: Language, productId: string) =>
  `/${language}/${CATALOG_SEGMENTS[language][StoreRoute.Product]}/${productId}`;

const isLanguage = (value: string | undefined): value is Language =>
  SUPPORTED_LANGUAGES.some((code) => code === value);

const transactionalEntries = Object.entries(TRANSACTIONAL_SEGMENTS) as [
  TransactionalRoute,
  string,
][];
const catalogRoutes = Object.values(StoreRoute).filter(
  (route): route is CatalogRoute => route === StoreRoute.Collection || route === StoreRoute.Product,
);

export const toInternalPath = (pathname: string): string => {
  const parts = pathname.split(PATH_SEPARATOR);
  const [, first, second] = parts;
  if (isLanguage(first) && second !== undefined) {
    const route = catalogRoutes.find((item) => CATALOG_SEGMENTS[first][item] === second);
    if (route) parts[2] = route;
    return parts.join(PATH_SEPARATOR);
  }
  const transactional = transactionalEntries.find(([, segment]) => segment === first);
  if (transactional) parts[1] = transactional[0];
  return parts.join(PATH_SEPARATOR);
};

export const toPublicPath = (pathname: string): string => {
  const parts = pathname.split(PATH_SEPARATOR);
  const [, first, second] = parts;
  if (isLanguage(first) && second !== undefined) {
    const route = catalogRoutes.find((item) => item === second);
    if (route) parts[2] = CATALOG_SEGMENTS[first][route];
    return parts.join(PATH_SEPARATOR);
  }
  const transactional = transactionalEntries.find(([route]) => route === first);
  if (transactional) parts[1] = transactional[1];
  return parts.join(PATH_SEPARATOR);
};

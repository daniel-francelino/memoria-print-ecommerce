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

const withSegment = (parts: string[], index: number, value: string | undefined): string => {
  const next = [...parts];
  if (value !== undefined) next[index] = value;
  return next.join(PATH_SEPARATOR);
};

const catalogInternal = (parts: string[], language: Language, second: string): string =>
  withSegment(
    parts,
    2,
    catalogRoutes.find((item) => CATALOG_SEGMENTS[language][item] === second),
  );

const catalogPublic = (parts: string[], language: Language, second: string): string =>
  withSegment(
    parts,
    2,
    catalogRoutes.find((item) => item === second) &&
      CATALOG_SEGMENTS[language][second as CatalogRoute],
  );

export const toInternalPath = (pathname: string): string => {
  const parts = pathname.split(PATH_SEPARATOR);
  const [, first, second] = parts;
  if (isLanguage(first) && second !== undefined) return catalogInternal(parts, first, second);
  return withSegment(parts, 1, transactionalEntries.find(([, segment]) => segment === first)?.[0]);
};

export const toPublicPath = (pathname: string): string => {
  const parts = pathname.split(PATH_SEPARATOR);
  const [, first, second] = parts;
  if (isLanguage(first) && second !== undefined) return catalogPublic(parts, first, second);
  return withSegment(parts, 1, transactionalEntries.find(([route]) => route === first)?.[1]);
};

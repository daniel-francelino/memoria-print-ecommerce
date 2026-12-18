import { SUPPORTED_LANGUAGES, type Language } from "./types";

export const StoreRoute = {
  Bag: "bag",
  Checkout: "checkout",
  Thanks: "thanks",
  Track: "track",
  Collection: "collection",
  Product: "product",
  Account: "account",
} as const;
export type StoreRoute = (typeof StoreRoute)[keyof typeof StoreRoute];

export const AccountRoute = {
  SignIn: "sign-in",
  SignUp: "sign-up",
  ForgotPassword: "forgot-password",
  ResetPassword: "reset-password",
  Link: "link",
  Addresses: "addresses",
  Favorites: "favorites",
  Orders: "orders",
  Settings: "settings",
  Support: "support",
  Code: "code",
  Password: "password",
  New: "new",
  Email: "email",
  Delete: "delete",
  Sessions: "sessions",
} as const;
export type AccountRoute = (typeof AccountRoute)[keyof typeof AccountRoute];

const STORE_SEGMENTS: Record<Language, Record<StoreRoute, string>> = {
  pt: {
    [StoreRoute.Bag]: "sacola",
    [StoreRoute.Checkout]: "pagamento",
    [StoreRoute.Thanks]: "obrigado",
    [StoreRoute.Track]: "acompanhar",
    [StoreRoute.Collection]: "colecao",
    [StoreRoute.Product]: "print",
    [StoreRoute.Account]: "conta",
  },
  en: {
    [StoreRoute.Bag]: "bag",
    [StoreRoute.Checkout]: "checkout",
    [StoreRoute.Thanks]: "thanks",
    [StoreRoute.Track]: "track",
    [StoreRoute.Collection]: "collection",
    [StoreRoute.Product]: "print",
    [StoreRoute.Account]: "account",
  },
  es: {
    [StoreRoute.Bag]: "bolsa",
    [StoreRoute.Checkout]: "pago",
    [StoreRoute.Thanks]: "gracias",
    [StoreRoute.Track]: "seguimiento",
    [StoreRoute.Collection]: "coleccion",
    [StoreRoute.Product]: "print",
    [StoreRoute.Account]: "cuenta",
  },
};

const ACCOUNT_SEGMENTS: Record<Language, Record<AccountRoute, string>> = {
  pt: {
    [AccountRoute.SignIn]: "entrar",
    [AccountRoute.SignUp]: "criar",
    [AccountRoute.ForgotPassword]: "recuperar",
    [AccountRoute.ResetPassword]: "redefinir",
    [AccountRoute.Link]: "ligar",
    [AccountRoute.Addresses]: "moradas",
    [AccountRoute.Favorites]: "favoritos",
    [AccountRoute.Orders]: "pedidos",
    [AccountRoute.Settings]: "definicoes",
    [AccountRoute.Support]: "apoio",
    [AccountRoute.Code]: "codigo",
    [AccountRoute.Password]: "palavra-passe",
    [AccountRoute.New]: "novo",
    [AccountRoute.Email]: "email",
    [AccountRoute.Delete]: "eliminar",
    [AccountRoute.Sessions]: "sessoes",
  },
  en: {
    [AccountRoute.SignIn]: "sign-in",
    [AccountRoute.SignUp]: "sign-up",
    [AccountRoute.ForgotPassword]: "forgot-password",
    [AccountRoute.ResetPassword]: "reset-password",
    [AccountRoute.Link]: "link",
    [AccountRoute.Addresses]: "addresses",
    [AccountRoute.Favorites]: "favorites",
    [AccountRoute.Orders]: "orders",
    [AccountRoute.Settings]: "settings",
    [AccountRoute.Support]: "support",
    [AccountRoute.Code]: "code",
    [AccountRoute.Password]: "password",
    [AccountRoute.New]: "new",
    [AccountRoute.Email]: "email",
    [AccountRoute.Delete]: "delete",
    [AccountRoute.Sessions]: "sessions",
  },
  es: {
    [AccountRoute.SignIn]: "entrar",
    [AccountRoute.SignUp]: "crear",
    [AccountRoute.ForgotPassword]: "recuperar",
    [AccountRoute.ResetPassword]: "restablecer",
    [AccountRoute.Link]: "vincular",
    [AccountRoute.Addresses]: "direcciones",
    [AccountRoute.Favorites]: "favoritos",
    [AccountRoute.Orders]: "pedidos",
    [AccountRoute.Settings]: "ajustes",
    [AccountRoute.Support]: "soporte",
    [AccountRoute.Code]: "codigo",
    [AccountRoute.Password]: "contrasena",
    [AccountRoute.New]: "nuevo",
    [AccountRoute.Email]: "correo",
    [AccountRoute.Delete]: "eliminar",
    [AccountRoute.Sessions]: "sesiones",
  },
};

const PATH_SEPARATOR = "/";
const NOT_FOUND_SEGMENT = "-";
const FIRST_PART = 1;
const ROUTE_PART = 2;
const ACCOUNT_CHILD_PART = 3;

const storeRoutes = Object.values(StoreRoute);
const accountRoutes = Object.values(AccountRoute);

const isLanguage = (value: string | undefined): value is Language =>
  SUPPORTED_LANGUAGES.some((code) => code === value);

const keyOf = <Key extends string>(
  table: Record<Key, string>,
  keys: readonly Key[],
  segment: string,
): Key | undefined => keys.find((key) => table[key] === segment);

const isKey = <Key extends string>(keys: readonly Key[], value: string): value is Key =>
  keys.some((key) => key === value);

export const storePath = (language: Language, route: StoreRoute): string =>
  `${PATH_SEPARATOR}${language}${PATH_SEPARATOR}${STORE_SEGMENTS[language][route]}`;

export const bagPath = (language: Language) => storePath(language, StoreRoute.Bag);
export const checkoutPath = (language: Language) => storePath(language, StoreRoute.Checkout);
export const thanksPath = (language: Language) => storePath(language, StoreRoute.Thanks);
export const trackPath = (language: Language) => storePath(language, StoreRoute.Track);
export const CHECKOUT_PARAM = "checkout";
export const REVIEW_PAGE_SEGMENT = "review";
export const REVIEW_TOKEN_PARAM = "token";

export const reviewPagePath = (language: Language) =>
  `${PATH_SEPARATOR}${language}${PATH_SEPARATOR}${REVIEW_PAGE_SEGMENT}`;

export const accountRootPath = (language: Language) => storePath(language, StoreRoute.Account);

export const accountPath = (language: Language, ...routes: AccountRoute[]): string =>
  [accountRootPath(language), ...routes.map((route) => ACCOUNT_SEGMENTS[language][route])].join(
    PATH_SEPARATOR,
  );

export const collectionIndexPath = (language: Language) =>
  storePath(language, StoreRoute.Collection);

export const collectionPath = (language: Language, slug: string) =>
  `${collectionIndexPath(language)}${PATH_SEPARATOR}${slug}`;

export const productPath = (language: Language, productId: string) =>
  `${storePath(language, StoreRoute.Product)}${PATH_SEPARATOR}${productId}`;

type Direction = "internal" | "public";

type Translation = { parts: string[]; found: boolean };

type Step = { segment: string; found: boolean; stop: boolean };

const accountStep = (language: Language, direction: Direction, segment: string): Step => {
  const table = ACCOUNT_SEGMENTS[language];
  if (direction === "public") {
    return isKey(accountRoutes, segment)
      ? { segment: table[segment], found: true, stop: false }
      : { segment, found: true, stop: true };
  }
  const route = keyOf(table, accountRoutes, segment);
  if (route) return { segment: route, found: true, stop: false };
  return { segment, found: !isKey(accountRoutes, segment), stop: true };
};

const translateAccount = (
  parts: string[],
  language: Language,
  direction: Direction,
): Translation => {
  const next = [...parts];
  for (let index = ACCOUNT_CHILD_PART; index < next.length; index += 1) {
    const step = accountStep(language, direction, next[index] ?? "");
    next[index] = step.segment;
    if (!step.found) return { parts: next, found: false };
    if (step.stop) break;
  }
  return { parts: next, found: true };
};

const translate = (pathname: string, direction: Direction): string => {
  const parts = pathname.split(PATH_SEPARATOR);
  const language = parts[FIRST_PART];
  const segment = parts[ROUTE_PART];
  if (!isLanguage(language) || segment === undefined) return pathname;
  if (direction === "public" && segment === NOT_FOUND_SEGMENT) {
    return [...parts.slice(0, ROUTE_PART), ...parts.slice(ROUTE_PART + 1)].join(PATH_SEPARATOR);
  }
  const table = STORE_SEGMENTS[language];
  const route =
    direction === "internal"
      ? keyOf(table, storeRoutes, segment)
      : isKey(storeRoutes, segment)
        ? segment
        : undefined;
  if (route === undefined) {
    return direction === "internal" && isKey(storeRoutes, segment)
      ? [...parts.slice(0, ROUTE_PART), NOT_FOUND_SEGMENT, ...parts.slice(ROUTE_PART)].join(
          PATH_SEPARATOR,
        )
      : pathname;
  }
  const next = [...parts];
  next[ROUTE_PART] = direction === "internal" ? route : table[route];
  if (route !== StoreRoute.Account) return next.join(PATH_SEPARATOR);
  const account = translateAccount(next, language, direction);
  return account.found
    ? account.parts.join(PATH_SEPARATOR)
    : [...parts.slice(0, ROUTE_PART), NOT_FOUND_SEGMENT, ...parts.slice(ROUTE_PART)].join(
        PATH_SEPARATOR,
      );
};

export const toInternalPath = (pathname: string): string => translate(pathname, "internal");

export const toPublicPath = (pathname: string): string => translate(pathname, "public");

export type StoreLocation = { language: Language; route: StoreRoute; rest: string[] };

export const storeLocationOf = (internalPathname: string): StoreLocation | null => {
  const parts = internalPathname.split(PATH_SEPARATOR);
  const language = parts[FIRST_PART];
  const route = parts[ROUTE_PART];
  if (!isLanguage(language) || route === undefined || !isKey(storeRoutes, route)) return null;
  return { language, route, rest: parts.slice(ACCOUNT_CHILD_PART) };
};

export const isStoreRoute = (internalPathname: string, route: StoreRoute): boolean => {
  const location = storeLocationOf(internalPathname);
  return location !== null && location.route === route;
};

export const publicAccountLocation = (
  pathname: string,
): { language: Language; rest: string[] } | null => {
  const location = storeLocationOf(toInternalPath(pathname));
  return location && location.route === StoreRoute.Account
    ? { language: location.language, rest: location.rest }
    : null;
};

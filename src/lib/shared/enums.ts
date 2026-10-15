/**
 * Enum-like values: declare `const Thing = { A: "a", B: "b" } as const` and
 * `type Thing = ValueOf<typeof Thing>`. The object is the single source of the values: code writes
 * `Thing.A` instead of "a", labels are `Record<Thing, string>` and zod uses `z.nativeEnum(Thing)`.
 */
export type ValueOf<T> = T[keyof T];

/** The value of a filter that means "no filter" (tabs, selects). */
export const ALL = "all";
export type All = typeof ALL;

/** How a product is offered. */
export const Offer = {
  Authorial: "authorial",
  Custom: "custom",
  Resale: "resale",
} as const;
export type Offer = ValueOf<typeof Offer>;

export const offerLabels: Record<Offer, string> = {
  [Offer.Authorial]: "Autoral",
  [Offer.Custom]: "Personalizada",
  [Offer.Resale]: "Revenda",
};

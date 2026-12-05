export type ValueOf<T> = T[keyof T];

export const ALL = "all";
export type All = typeof ALL;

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

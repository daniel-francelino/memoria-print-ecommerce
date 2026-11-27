import type { CriterionCode, CriterionStatus, MarketState } from "@/lib/shared/markets/types";

export type MarketListItem = {
  id: string;
  countryCode: string;
  name: string;
  state: MarketState;
  currency: string;
  updatedAt: string;
  criteriaDone: number;
  criteriaTotal: number;
};

export type MarketCriterionRow = {
  code: CriterionCode;
  status: CriterionStatus;
  evidence: string | null;
  verifiedAt: string | null;
};

export type MarketLogRow = {
  id: number;
  fromState: MarketState | null;
  toState: MarketState;
  reason: string;
  actorKind: string;
  createdAt: string;
};

export type MarketDetail = {
  id: string;
  countryCode: string;
  name: string;
  state: MarketState;
  currency: string;
  defaultLocale: string | null;
  locales: string[];
  urlPrefix: string | null;
  offers: string[];
  taxMode: string | null;
  dutyMode: string | null;
  shippingMode: string | null;
  minMarginKind: string | null;
  minMarginValue: number | null;
  weeklyOrderCap: number | null;
  paymentMethods: string[];
  notes: string | null;
  version: number;
  everSelling: boolean;
  criteria: MarketCriterionRow[];
  log: MarketLogRow[];
};

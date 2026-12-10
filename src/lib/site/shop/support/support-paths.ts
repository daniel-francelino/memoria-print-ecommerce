import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import type { Language } from "@/lib/shared/content/types";
import {
  SUPPORT_ORDER_NUMBER_MAX,
  SupportCategory,
  SupportRequestKind,
  supportOrderNumberField,
} from "@/lib/site/support/support-types";

export const supportThreadPath = (language: Language, number: number): string =>
  `${accountPath(language, AccountRoute.Support)}/${number}`;

export type SupportNewSearch = {
  order?: string;
  category?: SupportCategory;
  kind?: SupportRequestKind;
};

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined =>
  values.find((candidate) => candidate === value);

export const parseSupportOrderParam = (value: unknown): string | undefined => {
  if (typeof value !== "string" || value.length > SUPPORT_ORDER_NUMBER_MAX) return undefined;
  const parsed = supportOrderNumberField.safeParse(value);
  return parsed.success && parsed.data !== "" ? parsed.data : undefined;
};

export const parseSupportNewSearch = (raw: Record<string, unknown>): SupportNewSearch => {
  const order = parseSupportOrderParam(raw["order"]);
  const category = oneOf(Object.values(SupportCategory), raw["category"]);
  const kind = oneOf(Object.values(SupportRequestKind), raw["kind"]);
  return {
    ...(order ? { order } : {}),
    ...(category ? { category } : {}),
    ...(category === SupportCategory.DataRequest && kind ? { kind } : {}),
  };
};

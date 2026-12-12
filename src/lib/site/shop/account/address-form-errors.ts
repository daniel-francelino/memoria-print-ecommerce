import type { ZodIssue } from "zod";
import { REGION_REQUIRED_ISSUE } from "@/lib/shared/address/recipient-rules";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";

export const ADDRESS_COUNTRY_FIELD = "country";
const INVALID_CHARACTERS = "invalid_characters";
const POSTAL_PORTUGAL = "invalid_postal_portugal";

export type AddressErrorTexts = ShopTexts["addresses"]["errors"];

export const addressIssueMessage = (
  issue: ZodIssue,
  texts: AddressErrorTexts,
  fallback: string,
): string => {
  if (issue.path[0] === ADDRESS_COUNTRY_FIELD) return texts.country;
  if (issue.code === "custom" && issue.message === REGION_REQUIRED_ISSUE) {
    return texts.regionRequired;
  }
  if (issue.code === "custom" && issue.message === POSTAL_PORTUGAL) return texts.postalPortugal;
  if (issue.code === "too_small") return texts.required;
  if (issue.code === "too_big") return texts.tooLong(Number(issue.maximum));
  if (issue.code === "custom" && issue.message === INVALID_CHARACTERS) return texts.characters;
  return fallback;
};

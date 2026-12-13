import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const PRODUCT_REF_MAX = 200;
export const PRODUCT_REF_REDIRECTS_ENABLED = true;
const PRODUCT_REF_SLUG_PATTERN = /^[a-z0-9-]{1,80}$/i;
const PRODUCT_REF_UUID = z.string().uuid();

export const ProductRefMatch = {
  Current: "current",
  Uuid: "uuid",
  OtherLocale: "other_locale",
  FallbackPt: "fallback_pt",
  Superseded: "superseded",
  NotFound: "not_found",
} as const;
export type ProductRefMatch = ValueOf<typeof ProductRefMatch>;

export const productRefResultSchema = z.object({
  id: z.string().uuid().nullable(),
  slug: z.string().min(1).nullable(),
  matched: z.nativeEnum(ProductRefMatch),
});
export type ProductRefResult = z.infer<typeof productRefResultSchema>;

export const ProductRefKind = {
  Serve: "serve",
  Redirect: "redirect",
  NotFound: "notFound",
} as const;
export type ProductRefKind = ValueOf<typeof ProductRefKind>;

export type ProductRefDecision =
  | { kind: typeof ProductRefKind.Serve; id: string; slug: string }
  | { kind: typeof ProductRefKind.Redirect; id: string; slug: string }
  | { kind: typeof ProductRefKind.NotFound };

const NOT_FOUND: ProductRefDecision = { kind: ProductRefKind.NotFound };

export const decideProductRef = (
  ref: string,
  result: ProductRefResult,
  redirectsEnabled: boolean = PRODUCT_REF_REDIRECTS_ENABLED,
): ProductRefDecision => {
  const { id, slug, matched } = result;
  if (matched === ProductRefMatch.NotFound || !id || !slug) return NOT_FOUND;
  if (redirectsEnabled && slug !== ref) return { kind: ProductRefKind.Redirect, id, slug };
  return { kind: ProductRefKind.Serve, id, slug };
};

export const isProductRefShape = (ref: string): boolean =>
  PRODUCT_REF_UUID.safeParse(ref).success || PRODUCT_REF_SLUG_PATTERN.test(ref);

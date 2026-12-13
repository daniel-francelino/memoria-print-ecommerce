import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { UNAVAILABLE_MESSAGE } from "@/lib/site/shop/catalog.functions";
import {
  PRODUCT_REF_MAX,
  productRefResultSchema,
  type ProductRefResult,
} from "@/lib/site/shop/product-ref";

export const resolveProductRef = createServerFn({ method: "GET" })
  .validator(
    z.object({
      locale: z.enum(SUPPORTED_LANGUAGES),
      ref: z.string().min(1).max(PRODUCT_REF_MAX),
    }),
  )
  .handler(async ({ data }): Promise<Result<{ resolved: ProductRefResult }>> => {
    const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_product_ref", {
      p_locale: data.locale,
      p_ref: data.ref,
    });
    if (error) return fail(error, UNAVAILABLE_MESSAGE);
    const parsed = parseOutput(productRefResultSchema, raw, UNAVAILABLE_MESSAGE);
    return parsed.ok ? { ok: true, resolved: parsed.value } : parsed;
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";

const UNAVAILABLE_MESSAGE = "Indisponível no momento. Tente novamente mais tarde.";
const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
const MAX_LOCALES = 10;

const termsRequestSchema = z.object({
  locales: z.array(z.string().regex(LOCALE_PATTERN)).max(MAX_LOCALES),
});

const currentTermsSchema = z
  .object({
    id: z.string().uuid(),
    versionLabel: z.string(),
    locale: z.string(),
    withdrawalSummary: z.string().nullable().default(null),
    madeToOrderSummary: z.string().nullable().default(null),
  })
  .nullable();

export type CurrentTerms = NonNullable<z.infer<typeof currentTermsSchema>>;

export const getCurrentTerms = createServerFn({ method: "GET" })
  .validator(termsRequestSchema)
  .handler(async ({ data }): Promise<Result<{ terms: CurrentTerms | null }>> => {
    if (data.locales.length === 0) return { ok: true, terms: null };
    const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_current_terms", {
      p_locales: data.locales,
    });
    if (error) return fail(error, UNAVAILABLE_MESSAGE);
    const parsed = parseOutput(currentTermsSchema, raw, UNAVAILABLE_MESSAGE);
    return parsed.ok ? { ok: true, terms: parsed.value } : parsed;
  });

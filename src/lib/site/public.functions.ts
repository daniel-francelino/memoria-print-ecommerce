import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getSupabaseAnonClient } from "@/lib/supabase/anon";

import {
  publishedMediaSchema,
  publishedPagesSchema,
  publishedShowcaseSchema,
  settingSchemas,
} from "./schemas";
import type { PublishedSite } from "./types";

const publishedSchema = z.object({
  number: z.number().int(),
  publishedAt: z.string(),
  content: z.object({
    settings: z.object(settingSchemas),
    // Releases made before the showcase existed have none: an empty showcase.
    showcase: publishedShowcaseSchema.default({ collections: [], products: [] }),
    // Releases made before the pages existed have none: the site keeps its static texts.
    pages: publishedPagesSchema.default(null),
    // Public addresses of the images (releases made before phase 4 have none).
    media: publishedMediaSchema.default({}),
  }),
});

/**
 * Latest published release, read with the public key (no session), for the public site. Returns
 * null when nothing was published yet or the content cannot be read: the site then keeps its
 * static content, so it is never left empty (docs/cms-site.md, section 4.5).
 */
export const getPublishedSite = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedSite | null> => {
    const { data, error } = await getSupabaseAnonClient().rpc("site_published_content");
    if (error) {
      console.error("site_published_content failed", error.message);
      return null;
    }
    if (!data) return null;

    const parsed = publishedSchema.safeParse(data);
    if (!parsed.success) {
      console.error("site_published_content returned an unexpected shape");
      return null;
    }
    return {
      number: parsed.data.number,
      publishedAt: parsed.data.publishedAt,
      settings: parsed.data.content.settings,
      showcase: parsed.data.content.showcase,
      pages: parsed.data.content.pages as PublishedSite["pages"],
      media: parsed.data.content.media,
    };
  },
);

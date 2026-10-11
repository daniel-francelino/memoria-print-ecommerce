import { z } from "zod";

import {
  publishedCustomPagesSchema,
  publishedFairsSchema,
  publishedMediaSchema,
  publishedPagesSchema,
  publishedRedirectsSchema,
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
    // Releases made before phase 5 have no redirects.
    redirects: publishedRedirectsSchema.default([]),
    // Releases made before phase 6 have no new pages and no fairs.
    customPages: publishedCustomPagesSchema.default([]),
    fairs: publishedFairsSchema.default([]),
  }),
});

/**
 * Checks and reads a release as stored (`{number, publishedAt, content}`). Null when it does not
 * have the expected shape: callers then keep the static content.
 */
export function parsePublishedSite(data: unknown): PublishedSite | null {
  const parsed = publishedSchema.safeParse(data);
  if (!parsed.success) return null;
  return {
    number: parsed.data.number,
    publishedAt: parsed.data.publishedAt,
    settings: parsed.data.content.settings,
    showcase: parsed.data.content.showcase,
    pages: parsed.data.content.pages as PublishedSite["pages"],
    media: parsed.data.content.media,
    redirects: parsed.data.content.redirects,
    customPages: parsed.data.content.customPages as PublishedSite["customPages"],
    fairs: parsed.data.content.fairs,
  };
}

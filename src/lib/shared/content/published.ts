import { z } from "zod";

import {
  publishedFairsSchema,
  publishedLayoutsSchema,
  publishedMediaSchema,
  publishedMenusSchema,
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
    // Releases made before the dynamic pages (format < 6) fail here: the site then has no release to serve.
    pages: publishedPagesSchema,
    menus: publishedMenusSchema.default([]),
    layouts: publishedLayoutsSchema.default([]),
    // Public addresses of the images (releases made before phase 4 have none).
    media: publishedMediaSchema.default({}),
    // Releases made before phase 5 have no redirects.
    redirects: publishedRedirectsSchema.default([]),
    fairs: publishedFairsSchema.default([]),
  }),
});

/**
 * Checks and reads a release as stored (`{number, publishedAt, content}`). Null when it does not
 * have the expected shape: callers then treat it as «nothing to serve».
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
    menus: parsed.data.content.menus as PublishedSite["menus"],
    layouts: parsed.data.content.layouts as PublishedSite["layouts"],
    media: parsed.data.content.media,
    redirects: parsed.data.content.redirects,
    fairs: parsed.data.content.fairs,
  };
}

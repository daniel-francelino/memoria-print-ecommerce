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
    showcase: publishedShowcaseSchema.default({ collections: [], products: [] }),
    pages: publishedPagesSchema,
    menus: publishedMenusSchema.default([]),
    layouts: publishedLayoutsSchema.default([]),
    media: publishedMediaSchema.default({}),
    redirects: publishedRedirectsSchema.default([]),
    fairs: publishedFairsSchema.default([]),
  }),
});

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

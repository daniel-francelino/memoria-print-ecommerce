import { z } from "zod";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");

export const reportFiltersSchema = z.object({
  from: date,
  to: date,
  channel: z.string().max(31).optional(),
  offer: z.enum(["authorial", "custom"]).optional(),
  categoryId: id.optional(),
  collectionId: id.optional(),
  productId: id.optional(),
});

export const bucketSchema = z.enum(["day", "week", "month"]);

export const seriesSchema = reportFiltersSchema.extend({ bucket: bucketSchema });

export const groupSchema = z.enum(["product", "variant", "category", "collection"]);

export const topItemsSchema = reportFiltersSchema.extend({
  group: groupSchema,
  order: z.enum(["units", "revenue"]),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
});

export const exportItemsSchema = reportFiltersSchema.extend({
  group: groupSchema,
  order: z.enum(["units", "revenue"]),
});

export const channelsSchema = reportFiltersSchema.omit({ channel: true });

export const fairsSchema = z.object({
  from: date,
  to: date,
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
});

export const cashflowSchema = z.object({ from: date, to: date, bucket: bucketSchema });

export const productSearchSchema = z.object({ search: z.string().trim().max(80).optional() });

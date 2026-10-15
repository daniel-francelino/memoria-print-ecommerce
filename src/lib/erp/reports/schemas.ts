import { z } from "zod";
import { Offer } from "@/lib/erp/catalog/types";
import { Bucket, Group } from "@/lib/erp/reports/types";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");

export const reportFiltersSchema = z.object({
  from: date,
  to: date,
  channel: z.string().max(31).optional(),
  offer: z.nativeEnum(Offer).optional(),
  categoryId: id.optional(),
  collectionId: id.optional(),
  productId: id.optional(),
});

export const bucketSchema = z.nativeEnum(Bucket);

export const seriesSchema = reportFiltersSchema.extend({ bucket: bucketSchema });

export const groupSchema = z.nativeEnum(Group);

export const topItemsSchema = reportFiltersSchema.extend({
  group: groupSchema,
  order: z.enum(["units", "revenue"]),
  page: pageField,
  pageSize: pageSizeField(100),
});

export const exportItemsSchema = reportFiltersSchema.extend({
  group: groupSchema,
  order: z.enum(["units", "revenue"]),
});

export const channelsSchema = reportFiltersSchema.omit({ channel: true });

export const fairsSchema = z.object({
  from: date,
  to: date,
  page: pageField,
  pageSize: pageSizeField(100),
});

export const cashflowSchema = z.object({ from: date, to: date, bucket: bucketSchema });

export const productSearchSchema = z.object({ search: z.string().trim().max(80).optional() });

/** What the database answers for the report filters (checked before it is used). */
export const filterOptionsSchema = z.object({
  channels: z.array(z.object({ key: z.string(), name: z.string() })).default([]),
  categories: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  collections: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
});

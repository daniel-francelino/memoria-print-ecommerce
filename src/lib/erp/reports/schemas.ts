import { z } from "zod";
import { Offer } from "@/lib/erp/catalog/types";
import { ProductRanking, Bucket, Group } from "@/lib/erp/reports/types";
import { CURRENCY } from "@/lib/shared/format";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");

export const reportFiltersSchema = z.object({
  from: date,
  to: date,
  channel: z.string().max(31).optional(),
  currency: z.string().length(3).optional(),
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
  order: z.nativeEnum(ProductRanking),
  page: pageField,
  pageSize: pageSizeField(100),
});

export const exportItemsSchema = reportFiltersSchema.extend({
  group: groupSchema,
  order: z.nativeEnum(ProductRanking),
});

export const channelsSchema = reportFiltersSchema.omit({ channel: true });

export const fairsSchema = z.object({
  from: date,
  to: date,
  page: pageField,
  pageSize: pageSizeField(100),
});

export const cashflowSchema = z.object({
  from: date,
  to: date,
  bucket: bucketSchema,
  currency: z.string().length(3).optional(),
});

export const productSearchSchema = z.object({ search: z.string().trim().max(80).optional() });

export const filterOptionsSchema = z.object({
  channels: z.array(z.object({ key: z.string(), name: z.string() })).default([]),
  categories: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  collections: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  currencies: z.array(z.string()).default([]),
  baseCurrency: z.string().length(3).default(CURRENCY),
});

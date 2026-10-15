import { z } from "zod";

import type { ValueOf } from "@/lib/shared/enums";
export const SortDirection = {
  Asc: "asc",
  Desc: "desc",
} as const;
export type SortDirection = ValueOf<typeof SortDirection>;

/** Sort requested by a list: the column key plus a direction. `null` means the default order. */
export type ListSort = { key: string; dir: SortDirection } | null;

/** Sort fields of a list request, to spread into its zod schema. */
export const sortParams = {
  sort: z.string().max(40).optional(),
  dir: z.nativeEnum(SortDirection).optional(),
};

/** The `sort`/`dir` request fields for a list sort (nothing when the default order is used). */
export const sortRequest = (sort: ListSort) => (sort ? { sort: sort.key, dir: sort.dir } : {});

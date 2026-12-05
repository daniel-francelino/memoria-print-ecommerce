import type { z } from "zod";
import { saveMenuSchema } from "@/lib/shared/content/schemas";

export const formSchema = saveMenuSchema.omit({ menuId: true, version: true });

export type Value = z.infer<typeof formSchema>;

export type Item = Value["items"][number];

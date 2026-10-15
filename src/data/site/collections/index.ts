import type { Collection } from "@/lib/shared/content/collections-types";
import { fortalezaByTheSea } from "./fortaleza-by-the-sea";
import { portoInOrganicCutouts } from "./porto-in-organic-cutouts";

export * from "@/lib/shared/content/collections-types";
export { fortalezaByTheSea, portoInOrganicCutouts };

/**
 * Registry of every collection on the site. No API: add a collection by
 * creating its data file next to this one and listing it here.
 */
export const collections: Collection[] = [fortalezaByTheSea, portoInOrganicCutouts];

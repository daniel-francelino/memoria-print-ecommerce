import type { Collection } from "./types";
import { fortalezaByTheSea } from "./fortaleza-by-the-sea";

export * from "./types";
export { fortalezaByTheSea };

/**
 * Registry of every collection on the site. No API: add a collection by
 * creating its data file next to this one and listing it here.
 */
export const collections: Collection[] = [fortalezaByTheSea];

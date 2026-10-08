/**
 * Enum-like values: declare `const Thing = { A: "a", B: "b" } as const` and
 * `type Thing = ValueOf<typeof Thing>`. The object is the single source of the values: code writes
 * `Thing.A` instead of "a", labels are `Record<Thing, string>` and zod uses `z.nativeEnum(Thing)`.
 */
export type ValueOf<T> = T[keyof T];

/** The value of a filter that means "no filter" (tabs, selects). */
export const ALL = "all";
export type All = typeof ALL;

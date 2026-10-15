import { formatNumber } from "@/lib/shared/format";

import type { useRun } from "./fair-panels-shared";

/** A quantity as shown in the stock tables of a fair. */
export const qty = (value: number) => formatNumber(value);

/** «12,5» or «12.5» → 12.5 (NaN when it is not a number). */
export const parseQty = (text: string) => Number(text.trim().replace(",", "."));

/** The `run` of `useRun`: runs a server action with the busy state, the toast and the refresh. */
export type RunAction = ReturnType<typeof useRun>["run"];

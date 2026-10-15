import { formatNumber } from "@/lib/shared/format";
import type { useRun } from "@/hooks/shared/use-run";

export const qty = (value: number) => formatNumber(value);

export const parseQty = (text: string) => Number(text.trim().replace(",", "."));

export type RunAction = ReturnType<typeof useRun>["run"];

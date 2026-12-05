import { formatNumber } from "@/lib/shared/format";

export const formatCount = (value: number) => formatNumber(value, 0);

export const percent = (value: number | null) =>
  value === null ? "—" : `${formatNumber(value, 1)}%`;

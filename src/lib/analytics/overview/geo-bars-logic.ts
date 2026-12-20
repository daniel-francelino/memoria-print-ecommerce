const PERCENT_SCALE = 100;

export type GeoBarInput = { key: string; label: string; value: number; text: string };

export type GeoBarRow = {
  key: string;
  label: string;
  text: string;
  widthPercent: number;
};

export type GeoBars = {
  rows: GeoBarRow[];
  referencePercent: number | null;
};

export const geoBarsOf = (
  items: readonly GeoBarInput[],
  reference: number | null = null,
): GeoBars => {
  const positive = items.filter((item) => Number.isFinite(item.value) && item.value > 0);
  const scale = Math.max(reference ?? 0, ...positive.map((item) => item.value));
  const percentOf = (value: number) => (scale === 0 ? 0 : (value / scale) * PERCENT_SCALE);
  return {
    rows: positive
      .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key))
      .map((item) => ({
        key: item.key,
        label: item.label,
        text: item.text,
        widthPercent: percentOf(item.value),
      })),
    referencePercent: reference !== null && reference > 0 ? percentOf(reference) : null,
  };
};

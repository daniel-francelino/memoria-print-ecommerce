const CODE_PATTERN = /^MP-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;
const COMPACT_PATTERN = /^MP[A-HJKMNP-Z2-9]{8}$/;
const SEPARATORS = /[\s-]/g;
const GROUP_START = 2;
const GROUP_MIDDLE = 6;

export const isOrderCode = (value: unknown): value is string =>
  typeof value === "string" && CODE_PATTERN.test(value);

export const normalizeOrderCode = (value: string): string | null => {
  const compact = value.replace(SEPARATORS, "").toUpperCase();
  if (!COMPACT_PATTERN.test(compact)) return null;
  return `MP-${compact.slice(GROUP_START, GROUP_MIDDLE)}-${compact.slice(GROUP_MIDDLE)}`;
};

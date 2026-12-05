export const CODE_LENGTH = 6;

const NON_DIGITS = /\D/g;
const CODE_PATTERN = new RegExp(`^[0-9]{${CODE_LENGTH}}$`);

export const normalizeCode = (value: string): string =>
  value.replace(NON_DIGITS, "").slice(0, CODE_LENGTH);

export const isCompleteCode = (value: string): boolean => CODE_PATTERN.test(value.trim());

const FALLBACK_INITIAL = "?";

export const emailInitialOf = (email: string): string => {
  const first = Array.from(email.trim())[0];
  return first ? first.toLocaleUpperCase() : FALLBACK_INITIAL;
};

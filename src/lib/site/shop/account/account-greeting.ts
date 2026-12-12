import { emailInitialOf } from "@/lib/site/shop/account/account-initial";

const WHITESPACE = /\s+/u;

const cleanName = (name: string | null | undefined) => (name ?? "").trim();

export const greetingNameOf = (name: string | null | undefined, email: string): string => {
  const first = cleanName(name).split(WHITESPACE)[0];
  return first ? first : email;
};

const STARTS_WITH_LETTER = /^\p{L}/u;

export const initialOf = (name: string | null | undefined, email: string): string => {
  const clean = cleanName(name);
  return STARTS_WITH_LETTER.test(clean) ? emailInitialOf(clean) : emailInitialOf(email);
};

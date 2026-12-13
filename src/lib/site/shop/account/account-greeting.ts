import { emailInitialOf } from "@/lib/site/shop/account/account-initial";

const WHITESPACE = /\s+/u;

const cleanName = (name: string | null | undefined) => (name ?? "").trim();

export const greetingNameOf = (name: string | null | undefined, email: string): string => {
  const first = cleanName(name).split(WHITESPACE)[0];
  return first ? first : email;
};

const STARTS_WITH_LETTER = /^\p{L}/u;

export const initialsOf = (name: string | null | undefined): string | null => {
  const words = cleanName(name)
    .split(WHITESPACE)
    .filter((word) => STARTS_WITH_LETTER.test(word));
  const first = words[0];
  if (!first) return null;
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const pick = (word: string) => Array.from(word)[0]?.toLocaleUpperCase() ?? "";
  return `${pick(first)}${last ? pick(last) : ""}`;
};

export const initialOf = (name: string | null | undefined, email: string): string => {
  const clean = cleanName(name);
  return STARTS_WITH_LETTER.test(clean) ? emailInitialOf(clean) : emailInitialOf(email);
};

export type ProfileName = {
  name: string | null;
  firstName: string | null;
  lastName: string | null;
};

const pickLetter = (word: string) =>
  STARTS_WITH_LETTER.test(word) ? (Array.from(word)[0]?.toLocaleUpperCase() ?? "") : "";

export const profileGreetingOf = (profile: ProfileName, email: string): string => {
  const first = cleanName(profile.firstName);
  return first ? first : greetingNameOf(profile.name, email);
};

export const profileInitialsOf = (profile: ProfileName): string | null => {
  const first = pickLetter(cleanName(profile.firstName));
  if (!first) return initialsOf(profile.name);
  return `${first}${pickLetter(cleanName(profile.lastName))}`;
};

export const profileInitialOf = (profile: ProfileName, email: string): string => {
  const first = pickLetter(cleanName(profile.firstName));
  return first ? first : initialOf(profile.name, email);
};

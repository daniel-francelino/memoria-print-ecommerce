import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, SEO_TITLE_SUFFIX } from "@/lib/shared/seo-limits";

export const SEO_ELLIPSIS = "…";
const WORD_SEPARATOR = " ";
const WHITESPACE = /\s+/g;
const TRAILING_PUNCTUATION = /[\s,;:.\-–—]+$/u;

const symbolsOf = (text: string): string[] => Array.from(text);

export const normalizeSeoText = (text: string | null | undefined): string =>
  (text ?? "").replace(WHITESPACE, WORD_SEPARATOR).trim();

export const clampAtWord = (text: string | null | undefined, max: number): string => {
  const normalized = normalizeSeoText(text);
  const symbols = symbolsOf(normalized);
  if (symbols.length <= max) return normalized;
  const room = max - symbolsOf(SEO_ELLIPSIS).length;
  if (room < 1) return "";
  const head = symbols.slice(0, room);
  const boundary = symbols[room] === WORD_SEPARATOR ? room : head.lastIndexOf(WORD_SEPARATOR);
  const kept = boundary > 0 ? head.slice(0, boundary) : head;
  const trimmed = kept.join("").replace(TRAILING_PUNCTUATION, "");
  return trimmed ? `${trimmed}${SEO_ELLIPSIS}` : "";
};

export const composeSeoTitle = (name: string | null | undefined): string | null => {
  const normalized = normalizeSeoText(name);
  if (!normalized) return null;
  const budget = SEO_TITLE_MAX - symbolsOf(SEO_TITLE_SUFFIX).length;
  const part = clampAtWord(normalized, budget);
  return part ? `${part}${SEO_TITLE_SUFFIX}` : null;
};

export const clampSeoTitle = (title: string): string => clampAtWord(title, SEO_TITLE_MAX);

export const composeSeoDescription = (
  text: string | null | undefined,
  fallback?: string | null,
): string | null => {
  const primary = clampAtWord(text, SEO_DESCRIPTION_MAX);
  if (primary) return primary;
  return clampAtWord(fallback, SEO_DESCRIPTION_MAX) || null;
};

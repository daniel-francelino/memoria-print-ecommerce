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

const titlePageTail = (pageLabel: string | null | undefined): string =>
  pageLabel ? `, ${normalizeSeoText(pageLabel)}` : "";

const TITLE_DESCRIPTOR_SEPARATOR = ": ";
const LEAD_SEPARATOR = ": ";

const titleDescriptorTail = (descriptor: string | null | undefined): string => {
  const normalized = normalizeSeoText(descriptor);
  return normalized ? `${TITLE_DESCRIPTOR_SEPARATOR}${normalized}` : "";
};

const descriptionPageTail = (pageLabel: string | null | undefined): string =>
  pageLabel ? ` (${normalizeSeoText(pageLabel)})` : "";

export const composeSeoTitle = (
  name: string | null | undefined,
  pageLabel?: string | null,
  descriptor?: string | null,
): string | null => {
  const normalized = normalizeSeoText(name);
  if (!normalized) return null;
  const tail = `${titlePageTail(pageLabel)}${titleDescriptorTail(descriptor)}`;
  const budget = SEO_TITLE_MAX - symbolsOf(SEO_TITLE_SUFFIX).length - symbolsOf(tail).length;
  const part = clampAtWord(normalized, budget);
  return part ? `${part}${tail}${SEO_TITLE_SUFFIX}` : null;
};

export const clampSeoTitle = (title: string): string => clampAtWord(title, SEO_TITLE_MAX);

export const composeSeoDescription = (
  text: string | null | undefined,
  fallback?: string | null,
  pageLabel?: string | null,
  lead?: string | null,
): string | null => {
  const tail = descriptionPageTail(pageLabel);
  const normalizedLead = normalizeSeoText(lead);
  const head = normalizedLead ? `${normalizedLead}${LEAD_SEPARATOR}` : "";
  const max = SEO_DESCRIPTION_MAX - symbolsOf(tail).length - symbolsOf(head).length;
  const primary = clampAtWord(text, max);
  if (primary) return `${head}${primary}${tail}`;
  const secondary = clampAtWord(fallback, max);
  return secondary ? `${head}${secondary}${tail}` : null;
};

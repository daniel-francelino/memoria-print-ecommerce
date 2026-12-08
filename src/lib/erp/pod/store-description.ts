import { GelatoUnconfirmed } from "@/lib/shared/pod/gelato/unconfirmed";

export const STORE_DESCRIPTION_MAX = 2000;

const PARAGRAPH_SPLIT = /\n[ \t]*\n+/;
const LINE_BREAK = "<br>";

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

export function descriptionToHtml(text: string | null | undefined): string {
  if (!text) return "";
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(PARAGRAPH_SPLIT)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
  return paragraphs
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, LINE_BREAK)}</p>`)
    .join("");
}

export function isDescriptionEmpty(text: string | null | undefined): boolean {
  return !text || text.trim().length === 0;
}

export function isDescriptionTooLong(text: string | null | undefined): boolean {
  return (text?.length ?? 0) > STORE_DESCRIPTION_MAX;
}

export function storeDescriptionHtml(
  description: string | null | undefined,
  title: string,
  emptyAccepted: boolean = GelatoUnconfirmed.StoreEmptyDescriptionAccepted,
): string {
  const html = descriptionToHtml(description);
  if (html !== "" || emptyAccepted) return html;
  return descriptionToHtml(title.trim());
}

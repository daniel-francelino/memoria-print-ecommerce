import {
  button,
  codeBox,
  fallbackLeadOf,
  hasOmittedSummaryLines,
  heading,
  muted,
  notice,
  orderSummary,
  paragraph,
  type EmailTone,
  type OrderSummaryData,
  visibleSummaryLines,
} from "@/lib/shared/email/layout";
import type { EmailLocale } from "@/lib/shared/email/types";

export const BLOCK_TEXT_SEPARATOR = "\n\n";
const SUMMARY_LINE_SEPARATOR = "\n";

export type Block =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "button"; label: string; intro: string; url: string; fallback?: boolean | undefined }
  | { type: "codeBox"; label: string; code: string }
  | { type: "summary"; data: OrderSummaryData }
  | { type: "notice"; tone: EmailTone; text: string }
  | { type: "muted"; text: string; url?: string | undefined };

const summaryText = (data: OrderSummaryData) =>
  [
    ...visibleSummaryLines(data).map((line) => `${line.name} x ${line.quantity}: ${line.amount}`),
    ...(hasOmittedSummaryLines(data) ? [data.omittedLabel] : []),
    ...data.rows.map((row) => `${row.label}: ${row.amount}`),
    `${data.total.label}: ${data.total.amount}`,
  ].join(SUMMARY_LINE_SEPARATOR);

const blockHtml = (block: Block, locale: EmailLocale): string => {
  switch (block.type) {
    case "heading":
      return heading(block.text);
    case "paragraph":
      return paragraph(block.text);
    case "button":
      return `${paragraph(`${block.intro}:`)}${button({
        label: block.label,
        url: block.url,
        fallbackLead: block.fallback ? fallbackLeadOf(locale) : undefined,
      })}`;
    case "codeBox":
      return codeBox(block.label, block.code);
    case "summary":
      return orderSummary(block.data);
    case "notice":
      return notice({ tone: block.tone, text: block.text });
    case "muted":
      return muted(block.text, block.url);
  }
};

const blockText = (block: Block): string => {
  switch (block.type) {
    case "heading":
    case "paragraph":
    case "notice":
      return block.text;
    case "button":
      return `${block.intro}: ${block.url}`;
    case "codeBox":
      return `${block.label}: ${block.code}`;
    case "summary":
      return summaryText(block.data);
    case "muted":
      return block.url ? `${block.text}: ${block.url}` : block.text;
  }
};

export const renderBlocksHtml = (blocks: readonly Block[], locale: EmailLocale) =>
  blocks.map((block) => blockHtml(block, locale)).join("");

export const renderBlocksText = (blocks: readonly Block[]) =>
  blocks.map(blockText).join(BLOCK_TEXT_SEPARATOR);

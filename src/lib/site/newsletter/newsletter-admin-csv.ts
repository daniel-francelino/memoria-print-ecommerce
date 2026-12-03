import type { NewsletterExportRow } from "./newsletter-admin-types";

const BOM = "﻿";
const LINE_BREAK = "\r\n";
const FORMULA_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];
const CSV_HEADER = [
  "email",
  "status",
  "locale",
  "source",
  "consent_text_version",
  "consented_at",
  "confirmed_at",
  "created_at",
];

export const escapeCsvCell = (value: string): string => {
  const safe = FORMULA_PREFIXES.some((prefix) => value.startsWith(prefix)) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const buildNewsletterCsv = (rows: NewsletterExportRow[]): string => {
  const lines = [
    CSV_HEADER.map(escapeCsvCell).join(","),
    ...rows.map((row) =>
      [
        row.email,
        row.status,
        row.locale,
        row.source,
        row.consentTextVersion,
        row.consentedAt,
        row.confirmedAt ?? "",
        row.createdAt,
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];
  return `${BOM}${lines.join(LINE_BREAK)}${LINE_BREAK}`;
};

export const newsletterCsvFileName = (date: Date): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `newsletter-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`;
};

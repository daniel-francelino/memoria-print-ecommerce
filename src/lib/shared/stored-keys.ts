import type { ValueOf } from "@/lib/shared/enums";

export const StoredKey = {
  SalesChannel: "memoria.sales.channel",
  SalesFair: "memoria.sales.fair",
  ChatName: "memoria-print:chat-name",
  Language: "memoria-print-language",
  Market: "memoria-print-market",
  Currency: "memoria-print-currency",
  SitePreview: "memoria-print-site-preview",
  CalendarPrefs: "memoria.calendar.prefs",
  PosFloat: "memoria.pos.float",
} as const;
export type StoredKey = ValueOf<typeof StoredKey>;

export const chatReadKey = (token: string) => `memoria-print:chat-read:${token.slice(0, 16)}`;
export const posDraftKey = (sessionId: string) => `memoria.pos.${sessionId}.draft`;
export const posHeldKey = (sessionId: string) => `memoria.pos.${sessionId}.held`;

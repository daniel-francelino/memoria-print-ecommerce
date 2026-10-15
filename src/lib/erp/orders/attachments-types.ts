import type { UploadTicket } from "@/lib/shared/media/types";

export const MAX_ORDER_ATTACHMENTS = 5;

export const MAX_ORDER_LINKS = 10;

export type OrderAttachment = {
  id: string;
  itemId: string | null;
  title: string;
  note: string | null;
  source: "team" | "customer";
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  originalName: string | null;
  createdAt: string;
  thumbUrl: string | null;
  displayUrl: string | null;
};

export type OrderUploadTickets = { tickets: UploadTicket[] };

export type OrderAttachmentOutcome = { attachmentId: string };

export type OrderReferenceLink = {
  id: string;
  title: string;
  url: string;
  note: string | null;
  createdAt: string;
  source: "team" | "customer";
};

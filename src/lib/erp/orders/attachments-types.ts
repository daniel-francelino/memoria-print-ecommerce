import type { UploadTicket } from "@/lib/shared/media/types";
import type { ValueOf } from "@/lib/shared/enums";

export const AttachmentPurpose = {
  Reference: "reference",
  Art: "art",
} as const;
export type AttachmentPurpose = ValueOf<typeof AttachmentPurpose>;

export const FileSource = {
  Team: "team",
  Customer: "customer",
} as const;
export type FileSource = ValueOf<typeof FileSource>;

export const MAX_ORDER_ATTACHMENTS = 5;

export const MAX_ORDER_LINKS = 10;

export type OrderAttachment = {
  id: string;
  itemId: string | null;
  title: string;
  note: string | null;
  source: FileSource;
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
  source: FileSource;
};

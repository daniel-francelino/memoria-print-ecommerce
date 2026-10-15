import type { UploadTicket } from "@/lib/shared/media/types";

/** Most reference files an order keeps (also enforced by the database): more than that goes in a link. */
export const MAX_ORDER_ATTACHMENTS = 5;

/** Links to references (a drive folder, a transfer) an order keeps. */
export const MAX_ORDER_LINKS = 10;

/** A reference file of an order: an image or a PDF the customer or the team attached. */
export type OrderAttachment = {
  id: string;
  /** The line it belongs to; `null` for the order as a whole. */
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
  /** Short-lived signed links; `null` for a PDF (no picture) or when it could not be signed. */
  thumbUrl: string | null;
  displayUrl: string | null;
};

/** What the browser needs to upload the files of one batch. */
export type OrderUploadTickets = { tickets: UploadTicket[] };

export type OrderAttachmentOutcome = { attachmentId: string };

/** A link to references kept elsewhere (a drive folder, a transfer) that holds all the files. */
export type OrderReferenceLink = {
  id: string;
  title: string;
  url: string;
  note: string | null;
  createdAt: string;
  /** Who added it: the team, or the customer from the tracking page. */
  source: "team" | "customer";
};

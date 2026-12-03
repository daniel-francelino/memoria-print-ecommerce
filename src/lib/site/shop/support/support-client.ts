import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_MIMES,
} from "@/lib/site/support/support-types";
import { SupportFailure } from "@/lib/site/shop/support/support-outcome";

export type PickCandidate = { type: string; size: number };

export type PickResult<T extends PickCandidate> = {
  accepted: T[];
  rejection: SupportFailure | null;
};

const isAllowedMime = (type: string): boolean =>
  SUPPORT_ATTACHMENT_MIMES.some((mime) => mime === type);

export const pickSupportImages = <T extends PickCandidate>(
  currentCount: number,
  incoming: readonly T[],
): PickResult<T> => {
  const accepted: T[] = [];
  let rejection: SupportFailure | null = null;
  for (const item of incoming) {
    if (!isAllowedMime(item.type)) {
      rejection = SupportFailure.AttachmentMime;
    } else if (item.size < 1 || item.size > SUPPORT_ATTACHMENT_MAX_BYTES) {
      rejection = SupportFailure.AttachmentSize;
    } else if (currentCount + accepted.length >= SUPPORT_ATTACHMENT_MAX_COUNT) {
      rejection = SupportFailure.AttachmentCount;
    } else {
      accepted.push(item);
    }
  }
  return { accepted, rejection };
};

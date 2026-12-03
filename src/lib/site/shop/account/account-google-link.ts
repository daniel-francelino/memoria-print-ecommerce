import { maskEmail } from "@/lib/site/shop/account/account-auth-flow";
import { readGoogleCookie } from "@/lib/site/shop/account/account-google";

export type GoogleLinkPending = { pending: true; maskedEmail: string } | { pending: false };

export const NO_PENDING_LINK: GoogleLinkPending = { pending: false };

export const readPendingLink = async (
  secret: string | null,
  raw: string | null,
): Promise<GoogleLinkPending> => {
  if (!secret) return NO_PENDING_LINK;
  const cookie = await readGoogleCookie(secret, raw);
  if (!cookie || cookie.verifier !== "" || cookie.email === "") return NO_PENDING_LINK;
  return { pending: true, maskedEmail: maskEmail(cookie.email) };
};

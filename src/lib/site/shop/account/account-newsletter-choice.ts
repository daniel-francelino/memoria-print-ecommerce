import { NewsletterAccountSetStatus } from "@/lib/site/newsletter/newsletter-types";

export interface SignUpNewsletterDeps {
  readChoice: () => boolean;
  clearChoice: () => void;
  setNewsletter: (on: boolean) => Promise<{ status: string }>;
}

export async function applySignUpNewsletterChoice(deps: SignUpNewsletterDeps): Promise<boolean> {
  const wanted = deps.readChoice();
  deps.clearChoice();
  if (!wanted) return false;
  try {
    const outcome = await deps.setNewsletter(true);
    return outcome.status === NewsletterAccountSetStatus.Ok;
  } catch {
    return false;
  }
}

export const NewsletterSettingsMessage = {
  Saved: "saved",
  RateLimited: "rateLimited",
  Failed: "failed",
} as const;
export type NewsletterSettingsMessage =
  (typeof NewsletterSettingsMessage)[keyof typeof NewsletterSettingsMessage];

export const newsletterSettingsMessageOf = (status: string): NewsletterSettingsMessage => {
  if (status === NewsletterAccountSetStatus.Ok) return NewsletterSettingsMessage.Saved;
  if (status === NewsletterAccountSetStatus.RateLimited)
    return NewsletterSettingsMessage.RateLimited;
  return NewsletterSettingsMessage.Failed;
};

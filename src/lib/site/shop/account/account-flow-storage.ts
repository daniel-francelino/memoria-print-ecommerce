import { readStoredText, writeStored, writeStoredText } from "@/lib/shared/stored";
import {
  FLOW_EMAIL_STORAGE_KEY,
  NEWSLETTER_CHOICE_STORAGE_KEY,
  STEP_UP_REQUESTED_STORAGE_KEY,
} from "@/lib/site/shop/account/account-auth-flow";

const SESSION = "session";

export const readFlowEmail = (): string | null => readStoredText(FLOW_EMAIL_STORAGE_KEY, SESSION);

export const writeFlowEmail = (email: string) =>
  writeStoredText(FLOW_EMAIL_STORAGE_KEY, email.trim(), SESSION);

export const clearFlowEmail = () => writeStored(FLOW_EMAIL_STORAGE_KEY, null, SESSION);

export const readStepUpRequestedAt = (): number | null => {
  const raw = readStoredText(STEP_UP_REQUESTED_STORAGE_KEY, SESSION);
  const value = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(value) ? value : null;
};

export const writeStepUpRequestedAt = (at: number) =>
  writeStoredText(STEP_UP_REQUESTED_STORAGE_KEY, String(at), SESSION);

export const clearStepUpRequestedAt = () =>
  writeStored(STEP_UP_REQUESTED_STORAGE_KEY, null, SESSION);

const choiceOwnerOf = (email: string) => email.trim().toLowerCase();

export const writeNewsletterChoice = (email: string, on: boolean) => {
  if (!on) {
    writeStored(NEWSLETTER_CHOICE_STORAGE_KEY, null, SESSION);
    return;
  }
  writeStoredText(NEWSLETTER_CHOICE_STORAGE_KEY, choiceOwnerOf(email), SESSION);
};

export const readNewsletterChoice = (email: string): boolean => {
  const owner = readStoredText(NEWSLETTER_CHOICE_STORAGE_KEY, SESSION);
  return owner !== null && owner === choiceOwnerOf(email);
};

export const clearNewsletterChoice = () =>
  writeStored(NEWSLETTER_CHOICE_STORAGE_KEY, null, SESSION);

export const clearAccountFlowStorage = () => {
  clearFlowEmail();
  clearNewsletterChoice();
  clearStepUpRequestedAt();
};

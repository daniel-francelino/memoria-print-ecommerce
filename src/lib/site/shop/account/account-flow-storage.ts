import { readStoredText, writeStored, writeStoredText } from "@/lib/shared/stored";
import { FLOW_EMAIL_STORAGE_KEY } from "@/lib/site/shop/account/account-auth-flow";

const SESSION = "session";

export const readFlowEmail = (): string | null => readStoredText(FLOW_EMAIL_STORAGE_KEY, SESSION);

export const writeFlowEmail = (email: string) =>
  writeStoredText(FLOW_EMAIL_STORAGE_KEY, email.trim(), SESSION);

export const clearFlowEmail = () => writeStored(FLOW_EMAIL_STORAGE_KEY, null, SESSION);

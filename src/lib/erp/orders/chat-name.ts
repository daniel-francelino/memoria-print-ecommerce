import { StoredKey } from "@/lib/shared/stored-keys";
import { readStoredText, writeStoredText } from "@/lib/shared/stored";

export const readCustomerName = () => readStoredText(StoredKey.ChatName) ?? "";

export const saveCustomerName = (name: string) => writeStoredText(StoredKey.ChatName, name);

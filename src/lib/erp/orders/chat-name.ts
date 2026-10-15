import { attempt } from "@/lib/shared/attempt";

const NAME_KEY = "memoria-print:chat-name";

export const readCustomerName = () => {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

export const saveCustomerName = (name: string) => {
  attempt(() => {
    window.localStorage.setItem(NAME_KEY, name);
  });
};

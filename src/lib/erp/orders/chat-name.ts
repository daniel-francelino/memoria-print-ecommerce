/** The name the customer typed, kept on their device and shared by the chat and the quote answer. */
const NAME_KEY = "memoria-print:chat-name";

export const readCustomerName = () => {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

export const saveCustomerName = (name: string) => {
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    // Private mode: the name is simply asked again next time.
  }
};

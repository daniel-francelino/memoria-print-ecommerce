import { createContext, useContext, type RefObject } from "react";

export type ConsentControls = {
  enabled: boolean;
  reopen: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
};

export const ConsentContext = createContext<ConsentControls | null>(null);

export const useConsentControls = (): ConsentControls | null => useContext(ConsentContext);

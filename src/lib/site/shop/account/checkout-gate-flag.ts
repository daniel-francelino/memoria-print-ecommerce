import { readStoredText, writeStoredText } from "@/lib/shared/stored";

const GATE_FLAG_KEY = "memoria:checkout-gate";
const GATE_FLAG_ON = "1";
const GATE_FLAG_OFF = "";
const STORAGE_AREA = "session";

export const markCheckoutGate = (): boolean => {
  if (typeof window === "undefined") return false;
  if (readStoredText(GATE_FLAG_KEY, STORAGE_AREA) === GATE_FLAG_ON) return false;
  writeStoredText(GATE_FLAG_KEY, GATE_FLAG_ON, STORAGE_AREA);
  return true;
};

export const takeCheckoutGate = (): boolean => {
  if (typeof window === "undefined") return false;
  if (readStoredText(GATE_FLAG_KEY, STORAGE_AREA) !== GATE_FLAG_ON) return false;
  writeStoredText(GATE_FLAG_KEY, GATE_FLAG_OFF, STORAGE_AREA);
  return true;
};

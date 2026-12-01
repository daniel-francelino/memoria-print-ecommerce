import { useSyncExternalStore } from "react";

type Listener = () => void;

let open = false;
const listeners = new Set<Listener>();

const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const setBagDrawerOpen = (next: boolean) => {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
};

export const useBagDrawerOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );

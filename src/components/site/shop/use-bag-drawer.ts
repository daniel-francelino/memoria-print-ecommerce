import { useSyncExternalStore } from "react";

type Listener = () => void;

let open = false;
let automatic = false;
const listeners = new Set<Listener>();

const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const apply = (next: boolean, byAutomation: boolean) => {
  const nextAutomatic = next && byAutomation;
  if (open === next && automatic === nextAutomatic) return;
  open = next;
  automatic = nextAutomatic;
  listeners.forEach((listener) => listener());
};

export const setBagDrawerOpen = (next: boolean) => {
  apply(next, false);
};

export const readBagDrawerState = () => ({ open, automatic });

export const openBagDrawerAutomatically = () => {
  if (open) return;
  apply(true, true);
};

export const useBagDrawerOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );

export const useBagDrawerOpenedByUser = () =>
  useSyncExternalStore(
    subscribe,
    () => open && !automatic,
    () => false,
  );

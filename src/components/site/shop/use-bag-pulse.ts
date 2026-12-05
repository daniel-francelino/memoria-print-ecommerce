import { useSyncExternalStore } from "react";

type Listener = () => void;

const BAG_PULSE_MS = 600;

export const BAG_PULSE_CLASS =
  "motion-safe:animate-in motion-safe:zoom-in-125 motion-safe:duration-[600ms] text-terracota-escura";

let pulsing = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<Listener>();

const emit = () => listeners.forEach((listener) => listener());

const subscribe = (listener: Listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const pulseBag = () => {
  if (timer) clearTimeout(timer);
  pulsing = true;
  emit();
  timer = setTimeout(() => {
    pulsing = false;
    timer = null;
    emit();
  }, BAG_PULSE_MS);
};

export const useBagPulse = () =>
  useSyncExternalStore(
    subscribe,
    () => pulsing,
    () => false,
  );

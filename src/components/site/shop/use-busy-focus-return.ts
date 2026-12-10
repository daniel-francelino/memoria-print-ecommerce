import { useLayoutEffect, useRef } from "react";

export function useBusyFocusReturn(busy: boolean) {
  const origin = useRef<Element | null>(null);

  useLayoutEffect(() => {
    if (busy) {
      origin.current = document.activeElement;
      return;
    }
    const previous = origin.current;
    origin.current = null;
    if (!previous) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
  }, [busy]);
}

import { useEffect, useRef } from "react";

export const useDeferredAction = (busy: boolean, action: () => void) => {
  const queued = useRef(false);
  const latest = useRef(action);
  latest.current = action;

  useEffect(() => {
    if (busy || !queued.current) return;
    queued.current = false;
    latest.current();
  }, [busy]);

  return () => {
    if (busy) {
      queued.current = true;
      return;
    }
    action();
  };
};

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";

export function useAccountRun(focusRef?: RefObject<HTMLElement | null>) {
  const texts = useShopTexts().account;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const origin = useRef<Element | null>(null);

  useEffect(() => {
    if (busy || !origin.current) return;
    const previous = origin.current;
    origin.current = null;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const restorable = previous instanceof HTMLElement && previous.isConnected ? previous : null;
    (focusRef?.current ?? restorable)?.focus();
  }, [busy, focusRef]);

  const run = useCallback(
    async (action: () => Promise<string | null>) => {
      if (running.current) return;
      running.current = true;
      origin.current = document.activeElement;
      setError(null);
      setBusy(true);
      try {
        const failure = await action();
        if (failure) setError(failure);
      } catch {
        setError(texts.state.body.generic);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [texts.state.body.generic],
  );

  return { busy, error, setError, run };
}

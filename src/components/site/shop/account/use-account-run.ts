import { useCallback, useRef, useState } from "react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";

export function useAccountRun() {
  const texts = useShopTexts().account;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  const run = useCallback(
    async (action: () => Promise<string | null>) => {
      if (running.current) return;
      running.current = true;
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

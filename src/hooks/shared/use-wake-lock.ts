import { useEffect, useState } from "react";

type WakeLockSentinelLike = { release: () => Promise<void> };
type WakeLockApi = { request: (type: "screen") => Promise<WakeLockSentinelLike> };

/**
 * Keeps the screen on while `enabled` (a sale must not be interrupted by the screen locking). The browser drops
 * the lock when the tab is hidden, so it is asked for again when the tab comes back. Where the API does not exist
 * (older browsers) nothing happens and `supported` is false, so the screen can hide the switch.
 */
export function useWakeLock(enabled: boolean) {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);

  useEffect(() => {
    setSupported("wakeLock" in navigator);
  }, []);

  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) {
      setActive(false);
      return;
    }
    const api = (navigator as Navigator & { wakeLock: WakeLockApi }).wakeLock;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await api.request("screen");
        if (cancelled) {
          void next.release();
          return;
        }
        sentinel = next;
        setActive(true);
      } catch {
        // Refused (low battery, power saving): the screen then behaves as usual.
        setActive(false);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => undefined);
      setActive(false);
    };
  }, [enabled]);

  return { supported, active };
}

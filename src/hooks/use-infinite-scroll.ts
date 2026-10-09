import { useCallback, useEffect, useRef } from "react";

/**
 * Calls `onReach` whenever the returned element scrolls into view (a little before it does), for
 * lists that load the next page as the end comes near. Put the ref on an empty element after the
 * last row. While `enabled` is false (loading, or no more pages) nothing is observed.
 */
export function useInfiniteScroll<T extends Element>(onReach: () => void, enabled: boolean) {
  const node = useRef<T | null>(null);
  const callback = useRef(onReach);
  useEffect(() => {
    callback.current = onReach;
  });

  useEffect(() => {
    const element = node.current;
    if (!enabled || !element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) callback.current();
      },
      { rootMargin: "240px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  return useCallback((element: T | null) => {
    node.current = element;
  }, []);
}

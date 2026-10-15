import { useCallback, useEffect, useRef } from "react";

/** The closest ancestor that scrolls vertically (a dialog body, a panel), or `null` for the page. */
const scrollParentOf = (element: Element): Element | null => {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
  }
  return null;
};

/**
 * Calls `onReach` whenever the returned element scrolls into view (a little before it does), for
 * lists that load the next page as the end comes near. Put the ref on an empty element after the
 * last row. While `enabled` is false (loading, or no more pages) nothing is observed.
 *
 * The list may scroll inside a dialog or a panel instead of the page: the observer then watches
 * that container, so the margin that brings the next page early applies to it too.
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
      { root: scrollParentOf(element), rootMargin: "240px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  return useCallback((element: T | null) => {
    node.current = element;
  }, []);
}

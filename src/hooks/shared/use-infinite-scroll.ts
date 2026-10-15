import { useCallback, useEffect, useRef } from "react";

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

import { useEffect, useState } from "react";

/** Returns `value` after it stays unchanged for `delay` ms (e.g. to debounce a search box). */
export const useDebouncedValue = <T,>(value: T, delay = 300) => {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
};

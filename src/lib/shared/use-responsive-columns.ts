import { useEffect, useState } from "react";

/** Mirrors the grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 breakpoints used by the print grids. */
const BREAKPOINTS: { minWidth: number; columns: number }[] = [
  { minWidth: 1024, columns: 4 },
  { minWidth: 640, columns: 3 },
];

function computeColumns(width: number): number {
  for (const breakpoint of BREAKPOINTS) {
    if (width >= breakpoint.minWidth) return breakpoint.columns;
  }
  return 2;
}

/**
 * Tracks how many columns the current viewport renders (2/3/4), so a
 * virtualized grid can group items into the same rows the CSS grid would.
 * Starts at 2 to match the server-rendered markup, then corrects on mount.
 */
export function useResponsiveColumns(): number {
  const [columns, setColumns] = useState(2);

  useEffect(() => {
    function update() {
      setColumns(computeColumns(window.innerWidth));
    }
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return columns;
}

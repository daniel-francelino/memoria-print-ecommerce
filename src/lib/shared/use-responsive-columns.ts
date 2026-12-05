import { useEffect, useState } from "react";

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

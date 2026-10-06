import { useState } from "react";

/** A set of selected ids (rows, cards…) with the usual helpers. */
export function useIdSelection() {
  const [selected, setSelected] = useState<string[]>([]);

  return {
    selected,
    setSelected,
    has: (id: string) => selected.includes(id),
    toggle: (id: string, checked: boolean) =>
      setSelected((current) =>
        checked ? [...new Set([...current, id])] : current.filter((item) => item !== id),
      ),
    /** Selects or unselects all the given ids (for example every card of the page). */
    toggleMany: (ids: string[], checked: boolean) =>
      setSelected((current) =>
        checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)),
      ),
    clear: () => setSelected([]),
  };
}

export type IdSelection = ReturnType<typeof useIdSelection>;

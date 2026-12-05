import { useState } from "react";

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
    toggleMany: (ids: string[], checked: boolean) =>
      setSelected((current) =>
        checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)),
      ),
    clear: () => setSelected([]),
  };
}

export type IdSelection = ReturnType<typeof useIdSelection>;

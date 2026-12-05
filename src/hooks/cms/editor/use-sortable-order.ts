import { arrayMove } from "@dnd-kit/sortable";
import { useEffect, useRef, useState } from "react";

export function useOptimisticOrder<T extends { id: string }>(items: T[]) {
  const [pending, setPending] = useState<string[] | null>(null);
  const shown = pending
    ? [...items].sort((a, b) => pending.indexOf(a.id) - pending.indexOf(b.id))
    : items;
  return { shown, hold: setPending, settle: () => setPending(null) };
}

export type SortableOrder = {
  ids: string[];
  move: (from: number, to: number, animate?: boolean) => void;
  remove: (index: number) => void;
  slide: boolean;
  step: (index: number, direction: -1 | 1) => void;
};

export function useSortableOrder<T>({
  list,
  onChange,
  idOf,
}: {
  list: T[];
  onChange: (next: T[]) => void;
  idOf?: (item: T) => string;
}): SortableOrder {
  const generated = useRef<string[]>([]);
  if (!idOf && generated.current.length !== list.length) {
    generated.current = list.map((_, index) => generated.current[index] ?? crypto.randomUUID());
  }
  const ids = idOf ? list.map(idOf) : generated.current;

  const [slide, setSlide] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const move = (from: number, to: number, animate = false) => {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return;
    if (!idOf) generated.current = arrayMove(generated.current, from, to);
    if (animate) {
      setSlide(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setSlide(false), 400);
    }
    onChange(arrayMove(list, from, to));
  };
  const remove = (index: number) => {
    if (!idOf) generated.current = generated.current.filter((_, position) => position !== index);
    onChange(list.filter((_, position) => position !== index));
  };

  return {
    ids,
    move,
    remove,
    slide,
    step: (index, direction) => move(index, index + direction, true),
  };
}

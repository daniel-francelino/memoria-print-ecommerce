import type { Modifier } from "@dnd-kit/core";
import type { KeyboardEvent } from "react";

export const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export const applyOnEnter = (apply: () => void) => (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    apply();
  }
};

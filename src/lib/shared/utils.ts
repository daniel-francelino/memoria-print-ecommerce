import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Class of an entity `<form>`: bare inside a side panel (`id` given), a card on its own page. */
export function formClassName(embedded: boolean) {
  return embedded ? "space-y-4" : "space-y-4 rounded-2xl border border-border bg-card p-5";
}

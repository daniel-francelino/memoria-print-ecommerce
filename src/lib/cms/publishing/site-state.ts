import type { SiteState } from "@/lib/shared/content/types";

export function siteStateOf({
  marked,
  live,
  active = true,
}: {
  marked: boolean;
  live: boolean | null;
  active?: boolean;
}): SiteState {
  if (live === null) return marked ? (active ? "marked" : "leaving") : "off";
  if (live) return marked && active ? "live" : "leaving";
  return marked && active ? "marked" : "off";
}

export const siteStateLabels: Record<SiteState, string> = {
  off: "Fora do site",
  marked: "Entra na próxima publicação",
  live: "No ar",
  leaving: "Sai na próxima publicação",
};

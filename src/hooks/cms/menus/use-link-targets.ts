import { useQuery } from "@tanstack/react-query";
import { getLinkTargets } from "@/lib/cms/publishing/render.functions";

export function useLinkTargets() {
  return useQuery({
    queryKey: ["site-link-targets"],
    queryFn: () => getLinkTargets(),
    staleTime: 30_000,
  });
}

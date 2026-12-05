import { useQuery } from "@tanstack/react-query";
import { getLinkTargets } from "@/lib/cms/publishing/render.functions";
import { QueryKey } from "@/lib/shared/query-keys";

export function useLinkTargets() {
  return useQuery({
    queryKey: [QueryKey.SiteLinkTargets],
    queryFn: () => getLinkTargets(),
    staleTime: 30_000,
  });
}

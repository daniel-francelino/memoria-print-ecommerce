import { useQuery } from "@tanstack/react-query";
import { getLiveIds } from "@/lib/cms/settings/site.functions";
import type { LiveIds, SiteState } from "@/lib/shared/content/types";
import { siteStateOf } from "@/lib/cms/publishing/site-state";
import { QueryKey } from "@/lib/shared/query-keys";

export const LIVE_IDS_KEY = [QueryKey.SiteLiveIds] as const;

export function useLiveIds(): { live: LiveIds | null; loading: boolean } {
  const { data, isLoading } = useQuery({ queryKey: LIVE_IDS_KEY, queryFn: () => getLiveIds() });
  return { live: data?.ok ? data.live : null, loading: isLoading };
}

export function useSiteState(
  kind: keyof LiveIds,
  id: string,
  marked: boolean,
  active = true,
): SiteState | null {
  const { live, loading } = useLiveIds();
  if (loading) return null;
  return siteStateOf({ marked, live: live ? live[kind].includes(id) : null, active });
}

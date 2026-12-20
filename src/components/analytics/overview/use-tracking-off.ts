import { useQuery } from "@tanstack/react-query";
import { getRenderStatus } from "@/lib/analytics/overview/traffic.functions";
import { QueryKey } from "@/lib/shared/query-keys";

export function useTrackingOff(): boolean {
  const query = useQuery({
    queryKey: [QueryKey.ShopRenderStatus],
    queryFn: () => getRenderStatus(),
  });
  return query.data?.ok === true && !query.data.status.enabled;
}

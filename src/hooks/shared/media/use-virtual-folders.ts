import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { listVirtualFolders } from "@/lib/shared/media/sharing.functions";
import { QueryKey } from "@/lib/shared/query-keys";

export const VIRTUAL_FOLDERS_KEY = [QueryKey.MediaVirtualFolders] as const;

export function useVirtualFolders(enabled = true) {
  const { data, isLoading } = useQuery({
    queryKey: VIRTUAL_FOLDERS_KEY,
    queryFn: () => listVirtualFolders(),
    enabled,
  });
  const folders = useMemo(() => (data?.ok ? data.folders : []), [data]);
  return { folders, isLoading };
}

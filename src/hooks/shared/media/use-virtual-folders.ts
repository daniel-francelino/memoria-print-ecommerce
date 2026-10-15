import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { listVirtualFolders } from "@/lib/shared/media/sharing.functions";

/** Query key to invalidate after virtual folders (or their contents) change. */
export const VIRTUAL_FOLDERS_KEY = ["media-virtual-folders"] as const;

/** The virtual folders that have not expired, newest first. */
export function useVirtualFolders(enabled = true) {
  const { data, isLoading } = useQuery({
    queryKey: VIRTUAL_FOLDERS_KEY,
    queryFn: () => listVirtualFolders(),
    enabled,
  });
  const folders = useMemo(() => (data?.ok ? data.folders : []), [data]);
  return { folders, isLoading };
}

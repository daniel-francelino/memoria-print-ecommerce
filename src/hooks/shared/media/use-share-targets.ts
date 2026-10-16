import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { listShareTargets } from "@/lib/shared/media/sharing.functions";
import type { ShareTarget } from "@/lib/shared/media/sharing-types";
import { ShareKind } from "@/lib/shared/media/sharing-types";
import type { MediaFolder } from "@/lib/shared/media/types";
import { QueryKey } from "@/lib/shared/query-keys";

export const SHARE_TARGETS_KEY = [QueryKey.MediaShareTargets] as const;

export function useShareTargets(enabled = true) {
  const { data } = useQuery({
    queryKey: SHARE_TARGETS_KEY,
    queryFn: () => listShareTargets(),
    enabled,
    staleTime: 30_000,
  });
  const targets = useMemo(() => (data?.ok ? data.targets : []), [data]);

  const find = useCallback(
    (kind: ShareKind, id: string) =>
      targets.find((target) => target.kind === kind && target.id === id),
    [targets],
  );

  const folderExposure = useCallback(
    (folders: MediaFolder[], folderId: string | null | undefined): ShareTarget | undefined => {
      let node = folderId ? folders.find((folder) => folder.id === folderId) : undefined;
      let own = true;
      for (let guard = 0; node && guard < 5; guard += 1) {
        const target = find(ShareKind.Folder, node.id);
        if (target && (own || target.includeSubfolders)) return target;
        own = false;
        const parentId: string | null = node.parentId;
        node = parentId ? folders.find((folder) => folder.id === parentId) : undefined;
      }
      return undefined;
    },
    [find],
  );

  return { targets, find, folderExposure };
}

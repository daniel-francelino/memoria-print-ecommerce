import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { STORAGE_USAGE_KEY } from "@/components/shared/media/storage-meter";
import { useIdSelection } from "@/hooks/shared/use-id-selection";
import { useListState } from "@/hooks/shared/use-list-state";
import { SHARE_TARGETS_KEY } from "@/hooks/shared/media/use-share-targets";
import { VIRTUAL_FOLDERS_KEY, useVirtualFolders } from "@/hooks/shared/media/use-virtual-folders";
import { ALL } from "@/lib/shared/enums";
import type { MediaKind } from "@/lib/shared/media/limits";
import { listMedia } from "@/lib/shared/media/media.functions";
import type { MediaSort } from "@/lib/shared/media/schemas";
import { getVirtualFolder } from "@/lib/shared/media/sharing.functions";
import { MediaStatus } from "@/lib/shared/media/types";

export const MEDIA_PAGE_SIZE = 24;
export type MediaTab = "active" | "archived" | "all";
export type MediaKindFilter = MediaKind | "all";
export type MediaUsageFilter = "all" | "unused";

/**
 * What the media library screen shows and how it is filtered: the list, its filters, the paging,
 * the selection, and the refresh of everything that depends on the files (docs/auditoria-
 * componentes-reutilizaveis.md, R5). The screen only lays it out.
 */
export function useMediaLibrary(folderId: string | undefined) {
  const queryClient = useQueryClient();
  const list = useListState<MediaTab>(MediaStatus.Active);
  const [usage, setUsage] = useState<MediaUsageFilter>("all");
  const [kind, setKind] = useState<MediaKindFilter>("all");
  const [sort, setSort] = useState<MediaSort>("recent");
  const selection = useIdSelection();

  const query = useQuery({
    queryKey: [
      "media",
      list.status,
      usage,
      kind,
      sort,
      list.debouncedSearch,
      list.page,
      folderId ?? null,
    ],
    queryFn: () =>
      listMedia({
        data: {
          page: list.page,
          pageSize: MEDIA_PAGE_SIZE,
          status: list.status,
          usage,
          search: list.debouncedSearch || undefined,
          folderId: folderId ?? null,
          sort,
          ...(kind !== ALL ? { kind } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.ok ? query.data.rows : [];
  const pageIds = items.map((item) => item.id);

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["media"] });
    await queryClient.invalidateQueries({ queryKey: ["media-folders"] });
    await queryClient.invalidateQueries({ queryKey: ["media-picker"] });
    await queryClient.invalidateQueries({ queryKey: STORAGE_USAGE_KEY });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  const refreshVirtual = async () => {
    await queryClient.invalidateQueries({ queryKey: VIRTUAL_FOLDERS_KEY });
    await queryClient.invalidateQueries({ queryKey: ["media-virtual-folder"] });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  return {
    list,
    usage,
    setUsage,
    kind,
    setKind,
    sort,
    setSort,
    selection,
    searching: list.debouncedSearch !== "",
    query,
    items,
    pageIds,
    allSelected: pageIds.length > 0 && pageIds.every(selection.has),
    refreshAll,
    refreshVirtual,
  };
}

/** The virtual folder files are being collected into (`?collect=`), and the files it already has. */
export function useCollectedFolder(collectId: string | undefined) {
  const { folders } = useVirtualFolders();
  const collecting = collectId ? folders.find((folder) => folder.id === collectId) : undefined;
  const collected = useQuery({
    queryKey: ["media-virtual-folder", collectId],
    queryFn: () => getVirtualFolder({ data: { id: collectId ?? "" } }),
    enabled: collecting !== undefined,
  });
  const collectedIds = new Set(
    collected.data?.ok ? collected.data.items.map((item) => item.id) : [],
  );
  return { collecting, collectedIds };
}

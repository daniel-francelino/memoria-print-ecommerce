import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { listMediaFolders } from "@/lib/shared/media/media.functions";
import { folderTrail } from "@/lib/shared/media/types";

export function useMediaFolders(folderId: string | null | undefined, enabled = true) {
  const { data, isLoading } = useQuery({
    queryKey: ["media-folders"],
    queryFn: () => listMediaFolders(),
    enabled,
  });
  const folders = useMemo(() => (data?.ok ? data.folders : []), [data]);
  const current = folderId ? folders.find((folder) => folder.id === folderId) : undefined;
  const trail = useMemo(() => folderTrail(folders, current), [folders, current]);
  const children = folders.filter((folder) => (folder.parentId ?? null) === (current?.id ?? null));

  return { folders, current, trail, children, isLoading };
}

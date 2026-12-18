import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { getSiteImagePictures } from "@/lib/cms/media/media.functions";
import type { BlockPictures } from "@/lib/cms/editor/block-fields";
import { QueryKey } from "@/lib/shared/query-keys";

export function useBlockPictures(ids: string[]): BlockPictures {
  const [remembered, setRemembered] = useState<Record<string, string | null>>({});
  const key = [...ids].sort();
  const query = useQuery({
    queryKey: [QueryKey.SiteImagePictures, "block", ...key],
    queryFn: () => getSiteImagePictures({ data: { ids: key } }),
    enabled: key.length > 0,
  });
  const fetched: Record<string, string | null> = {};
  if (query.data?.ok) {
    for (const [versionId, picture] of Object.entries(query.data.pictures)) {
      fetched[versionId] = picture.thumbUrl;
    }
  }
  const remember = useCallback(
    (versionId: string, url: string | null) =>
      setRemembered((current) => ({ ...current, [versionId]: url })),
    [],
  );
  return {
    urls: { ...fetched, ...remembered },
    loading: key.length > 0 && query.isPending,
    remember,
  };
}

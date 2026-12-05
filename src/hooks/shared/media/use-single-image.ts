import { useEffect, useState } from "react";
import type { MediaItem, SingleImage } from "@/lib/shared/media/types";

export function useSingleImage(initial: SingleImage | null) {
  const [picked, setPicked] = useState<MediaItem | null>(null);
  const [removed, setRemoved] = useState(false);
  const [alt, setAlt] = useState(initial?.alt ?? "");

  const signature = `${initial?.versionId ?? ""}${initial?.alt ?? ""}`;
  useEffect(() => {
    setPicked(null);
    setRemoved(false);
    setAlt(initial?.alt ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const hasImage = !removed && (picked !== null || initial !== null);
  const url = removed ? null : (picked?.version?.displayUrl ?? initial?.displayUrl ?? null);
  const versionId = removed ? null : (picked?.version?.id ?? initial?.versionId ?? null);

  return {
    hasImage,
    url,
    versionId,
    alt,
    setAlt,
    dirty: picked !== null || removed || (initial !== null && alt !== initial.alt),
    pick: (item: MediaItem | null) => {
      setPicked(item);
      setRemoved(false);
    },
    remove: () => {
      setPicked(null);
      setRemoved(true);
    },
    reset: () => {
      setPicked(null);
      setRemoved(false);
      setAlt(initial?.alt ?? "");
    },
  };
}

export type SingleImageDraft = ReturnType<typeof useSingleImage>;

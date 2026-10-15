import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { MAX_ZIP_FILES } from "@/lib/shared/media/limits";
import { prepareDownload } from "@/lib/shared/media/download.functions";
import { downloadEntries, type DownloadProgress } from "@/lib/shared/media/zip-download";

export type DownloadSource =
  { assetIds: string[] } | { folderId: string } | { virtualFolderId: string };

/**
 * Downloads files, a folder or a virtual folder: one file as it is, several as a `.zip`. Shows
 * progress and reports files that could not be fetched.
 */
export function useBatchDownload() {
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const running = useRef(false);

  const run = useCallback(async (source: DownloadSource) => {
    if (running.current) return;
    if ("assetIds" in source && source.assetIds.length > MAX_ZIP_FILES) {
      toast.error(`Escolha no máximo ${MAX_ZIP_FILES} arquivos de cada vez.`);
      return;
    }
    running.current = true;
    setProgress({ done: 0, total: 0 });
    try {
      const prepared = await prepareDownload({ data: source });
      if (!prepared.ok) {
        toast.error(prepared.message);
        return;
      }
      const { failed } = await downloadEntries(prepared.entries, prepared.zipName, setProgress);
      if (failed.length === 0) {
        toast.success(
          prepared.entries.length === 1
            ? "Descarga concluída."
            : `${prepared.entries.length} arquivos baixados.`,
        );
      } else if (failed.length === prepared.entries.length) {
        toast.error("Não foi possível baixar os arquivos. Tente de novo.");
      } else {
        toast.warning(
          `${failed.length} ${failed.length === 1 ? "arquivo falhou" : "arquivos falharam"}: ${failed.slice(0, 3).join(", ")}${failed.length > 3 ? "…" : ""}`,
        );
      }
    } catch {
      toast.error("A descarga falhou. Tente de novo.");
    } finally {
      running.current = false;
      setProgress(null);
    }
  }, []);

  return { run, busy: progress !== null, progress };
}

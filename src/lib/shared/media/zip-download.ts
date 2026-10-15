import { Zip, ZipPassThrough } from "fflate";

/** One file of a download: its path inside the `.zip` and a short-lived link to read it. */
export type DownloadEntry = { path: string; url: string; size: number };

export type DownloadProgress = { done: number; total: number };

const save = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/**
 * Downloads the files and saves them: a single file as it is, several as one `.zip`. The archive
 * is built in the browser from the links (no compression: images and PDF are already compressed).
 * Files that cannot be fetched are skipped and returned in `failed`.
 */
export async function downloadEntries(
  entries: DownloadEntry[],
  zipName: string,
  onProgress?: (progress: DownloadProgress) => void,
  signal?: AbortSignal,
): Promise<{ failed: string[] }> {
  const failed: string[] = [];
  let done = 0;
  const tick = () => onProgress?.({ done, total: entries.length });
  tick();

  if (entries.length === 1) {
    const entry = entries[0] as DownloadEntry;
    const response = await fetch(entry.url, signal ? { signal } : {});
    if (!response.ok) return { failed: [entry.path] };
    done = 1;
    tick();
    save(await response.blob(), entry.path.split("/").pop() ?? entry.path);
    return { failed };
  }

  const chunks: Uint8Array[] = [];
  let zipError: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) zipError = error;
    else chunks.push(chunk);
  });

  for (const entry of entries) {
    if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
    const response = await fetch(entry.url, signal ? { signal } : {}).catch((error: unknown) => {
      if (signal?.aborted) throw error;
      return null;
    });
    if (!response?.ok || !response.body) {
      failed.push(entry.path);
      done += 1;
      tick();
      continue;
    }

    const file = new ZipPassThrough(entry.path);
    zip.add(file);
    const reader = response.body.getReader();
    for (;;) {
      const { done: finished, value } = await reader.read();
      if (finished) break;
      file.push(value, false);
    }
    file.push(new Uint8Array(0), true);
    done += 1;
    tick();
  }

  zip.end();
  if (zipError) throw zipError;
  if (failed.length < entries.length) {
    save(new Blob(chunks as BlobPart[], { type: "application/zip" }), zipName);
  }
  return { failed };
}

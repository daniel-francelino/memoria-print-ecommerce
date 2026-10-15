/** Turns the rows of the library into what the app shows (shared by the media server functions). */
import type { MediaItem, MediaStatus, MediaVersionInfo } from "./types";

export type RawVersion = {
  id: string;
  version_number: number;
  storage_key: string;
  thumb_key: string | null;
  display_key: string | null;
  mime: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  original_name: string | null;
  created_at: string;
};

export const VERSION_COLUMNS =
  "id, version_number, storage_key, thumb_key, display_key, mime, size_bytes, width, height, original_name, created_at";

export const toVersion = (raw: RawVersion, urls: Map<string, string>): MediaVersionInfo => ({
  id: raw.id,
  versionNumber: raw.version_number,
  mime: raw.mime,
  sizeBytes: Number(raw.size_bytes),
  width: raw.width,
  height: raw.height,
  originalName: raw.original_name,
  createdAt: raw.created_at,
  // Derivatives are optional: fall back to the original when one is missing.
  thumbUrl:
    urls.get(raw.thumb_key ?? "") ??
    urls.get(raw.display_key ?? "") ??
    urls.get(raw.storage_key) ??
    null,
  displayUrl: urls.get(raw.display_key ?? "") ?? urls.get(raw.storage_key) ?? null,
});

export const latest = (versions: RawVersion[]) =>
  [...versions].sort((a, b) => b.version_number - a.version_number)[0];

export const toItem = (row: Record<string, unknown>, urls: Map<string, string>): MediaItem => {
  const newest = latest((row["media_versions"] ?? []) as RawVersion[]);
  return {
    id: row["id"] as string,
    title: row["title"] as string,
    status: row["status"] as MediaStatus,
    tags: (row["tags"] ?? []) as string[],
    createdAt: row["created_at"] as string,
    version: newest ? toVersion(newest, urls) : null,
  };
};

export const keysOf = (versions: RawVersion[]) =>
  versions.flatMap((version) => [version.thumb_key, version.display_key, version.storage_key]);

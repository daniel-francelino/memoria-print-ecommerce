export type UploadTarget = {
  path: string;
  token: string;
  url?: string;
};

export type StorageResult = { ok: true } | { ok: false; message: string };

export type ObjectInfo = { size: number; contentType: string | null };

export type StorageListing = { key: string; size: number; modifiedAt?: number };

export interface ServerStorage {
  createUploadTarget(path: string, contentType?: string): Promise<UploadTarget | null>;
  signUrls(
    paths: (string | null | undefined)[],
    seconds: number,
    downloadName?: string,
    stable?: boolean,
  ): Promise<Map<string, string>>;
  stat(path: string): Promise<ObjectInfo | null>;
  download(path: string): Promise<Blob | null>;
  readRange(path: string, start: number, end: number): Promise<Uint8Array | null>;
  list?(prefix: string): Promise<{ objects: StorageListing[]; truncated: boolean } | null>;
  remove(paths: (string | null | undefined)[]): Promise<StorageResult>;
}

export interface BrowserStorage {
  upload(target: UploadTarget, body: Blob, contentType: string): Promise<boolean>;
}

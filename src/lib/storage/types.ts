/**
 * What the app needs from file storage, whatever provider is behind it. Everything that reads,
 * writes or removes files goes through these interfaces (see `./index.ts`), so moving to
 * another provider means writing one new implementation instead of touching the features.
 */

/** Where the browser may upload one object, as issued by the server. */
export type UploadTarget = {
  /** The object's key in the bucket. */
  path: string;
  /** Provider credential for this single upload (opaque to the app). */
  token: string;
};

export type StorageResult = { ok: true } | { ok: false; message: string };

/** Storage operations that run on the server, with the caller's own permissions. */
export interface ServerStorage {
  /** Issues a one-off upload target for a new object, or `null` when it cannot be issued. */
  createUploadTarget(path: string): Promise<UploadTarget | null>;
  /** Temporary download links by object key; keys that cannot be signed are left out. */
  signUrls(
    paths: (string | null | undefined)[],
    seconds: number,
    downloadName?: string,
  ): Promise<Map<string, string>>;
  /** The bytes of an object, or `null` when it is not there. */
  download(path: string): Promise<Blob | null>;
  /** Removes objects; keys that are empty or missing are ignored. */
  remove(paths: (string | null | undefined)[]): Promise<StorageResult>;
}

/** Storage operations that run in the browser. */
export interface BrowserStorage {
  /** Uploads a file to a target issued by the server. Resolves to whether it worked. */
  upload(target: UploadTarget, body: Blob, contentType: string): Promise<boolean>;
}

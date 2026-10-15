/**
 * What the app needs from file storage, whatever provider is behind it. Everything that reads,
 * writes or removes files goes through these interfaces (see `./index.ts` and `./server.ts`), so
 * moving to another provider means writing one new implementation instead of touching the features.
 */

/** Where the browser may upload one object, as issued by the server. */
export type UploadTarget = {
  /** The object's key in the bucket. */
  path: string;
  /** Provider credential for this single upload (opaque to the app). */
  token: string;
  /** Set when the provider uploads with a plain pre-signed `PUT` to this address. */
  url?: string;
};

export type StorageResult = { ok: true } | { ok: false; message: string };

/** Size and type of a stored object, without reading it. */
export type ObjectInfo = { size: number; contentType: string | null };

/** Storage operations that run on the server. */
export interface ServerStorage {
  /**
   * Issues a one-off upload target for a new object, or `null` when it cannot be issued. A
   * provider that can bind the upload to a `contentType` does; the caller must not rely on it and
   * checks the stored object afterwards (`stat`).
   */
  createUploadTarget(path: string, contentType?: string): Promise<UploadTarget | null>;
  /**
   * Temporary download links by object key; keys that cannot be signed are left out. With `stable`
   * (pictures shown on screen) a provider that can returns the same address for every request in
   * the same day, and tells the browser it may keep the picture, so moving between pages does not
   * read the object again. Such a link outlives `seconds` by up to two days.
   */
  signUrls(
    paths: (string | null | undefined)[],
    seconds: number,
    downloadName?: string,
    stable?: boolean,
  ): Promise<Map<string, string>>;
  /** Size and type of an object, or `null` when it is not there. */
  stat(path: string): Promise<ObjectInfo | null>;
  /** The bytes of an object, or `null` when it is not there. */
  download(path: string): Promise<Blob | null>;
  /** A slice of an object (inclusive byte offsets), or `null` when it cannot be read. */
  readRange(path: string, start: number, end: number): Promise<Uint8Array | null>;
  /**
   * Every object under a prefix with its size, to check the bucket against the database. `null`
   * when the provider cannot list, or the listing was cut short (`truncated` says so).
   */
  list?(
    prefix: string,
  ): Promise<{ objects: { key: string; size: number }[]; truncated: boolean } | null>;
  /** Removes objects; keys that are empty or missing are ignored. */
  remove(paths: (string | null | undefined)[]): Promise<StorageResult>;
}

/** Storage operations that run in the browser. */
export interface BrowserStorage {
  /** Uploads a file to a target issued by the server. Resolves to whether it worked. */
  upload(target: UploadTarget, body: Blob, contentType: string): Promise<boolean>;
}

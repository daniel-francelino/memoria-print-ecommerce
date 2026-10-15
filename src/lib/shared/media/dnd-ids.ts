/** Ids used to drag library images onto folders (`null` is the root of the library). */
export const assetDragId = (assetId: string) => `asset:${assetId}`;
export const folderDropId = (folderId: string | null) => `folder:${folderId ?? "root"}`;

/** The asset id of a drag id, or `undefined` when it is not an image. */
export const parseAssetDrag = (id: string) =>
  id.startsWith("asset:") ? id.slice("asset:".length) : undefined;

/** The folder of a drop id: an id, `null` for the root, or `undefined` when it is not a folder. */
export const parseFolderDrop = (id: string) =>
  id.startsWith("folder:") ? (id === "folder:root" ? null : id.slice("folder:".length)) : undefined;

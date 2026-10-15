export const assetDragId = (assetId: string) => `asset:${assetId}`;
export const folderDropId = (folderId: string | null) => `folder:${folderId ?? "root"}`;

export const parseAssetDrag = (id: string) =>
  id.startsWith("asset:") ? id.slice("asset:".length) : undefined;

export const parseFolderDrop = (id: string) =>
  id.startsWith("folder:") ? (id === "folder:root" ? null : id.slice("folder:".length)) : undefined;

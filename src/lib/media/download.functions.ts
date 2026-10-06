import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/auth/server-guards";
import { denied, fail, type Result } from "@/lib/server-utils";

import { MAX_ZIP_BYTES, MAX_ZIP_FILES, formatBytes } from "./limits";
import { signUrls } from "./signing";
import type { DownloadEntry } from "./zip-download";
import { downloadNameOf, safeSegment, uniquePath, zipNameOf } from "./zip-names";

const id = z.string().uuid();

/** What to download: some files, a folder with everything inside, or a virtual folder. */
export const prepareDownloadSchema = z
  .object({
    assetIds: z.array(id).min(1).max(MAX_ZIP_FILES).optional(),
    folderId: id.optional(),
    virtualFolderId: id.optional(),
  })
  .refine(
    (value) =>
      [value.assetIds, value.folderId, value.virtualFolderId].filter((part) => part !== undefined)
        .length === 1,
    { message: "Indique o que descarregar." },
  );

type Version = {
  version_number: number;
  storage_key: string;
  mime: string;
  size_bytes: number;
  original_name: string | null;
};

type AssetRow = {
  id: string;
  title: string;
  folder_id: string | null;
  status: string;
  media_versions: Version[] | null;
};

const COLUMNS =
  "id, title, folder_id, status, media_versions(version_number, storage_key, mime, size_bytes, original_name)";

const LINK_SECONDS = 900;

/**
 * Lists what a download contains, each file with a short-lived link, ready for the browser to
 * assemble. The browser builds the `.zip`, so the amount is capped (see `zip-download.ts`).
 * Needs `media.view`, the same permission that already allows downloading one original.
 */
export const prepareDownload = createServerFn({ method: "POST" })
  .validator(prepareDownloadSchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ zipName: string; entries: DownloadEntry[]; totalBytes: number }>> => {
      const caller = await requireActionServer("media.view");
      if (!caller) return denied;

      let label = "ficheiros";
      let assets: AssetRow[] = [];
      /** Folder path of each asset inside the archive (folders only). */
      const folderOf = new Map<string, string>();

      if (data.assetIds) {
        const { data: rows, error } = await caller.supabase
          .from("media_assets")
          .select(COLUMNS)
          .in("id", data.assetIds)
          .neq("status", "deleting");
        if (error) return fail(error, "Não foi possível preparar a descarga.");
        assets = (rows ?? []) as unknown as AssetRow[];
      } else if (data.folderId) {
        const { data: folders, error } = await caller.supabase
          .from("media_folders")
          .select("id, parent_id, name")
          .limit(500);
        if (error) return fail(error, "Não foi possível preparar a descarga.");

        const list = (folders ?? []) as { id: string; parent_id: string | null; name: string }[];
        const root = list.find((folder) => folder.id === data.folderId);
        if (!root) return { ok: false, message: "Pasta não encontrada." };
        label = root.name;

        // The folder and everything below it, each with its path relative to the folder.
        const paths = new Map<string, string>([[root.id, ""]]);
        for (let pass = 0; pass < 4; pass += 1) {
          for (const folder of list) {
            const parent = folder.parent_id ? paths.get(folder.parent_id) : undefined;
            if (parent !== undefined && !paths.has(folder.id)) {
              paths.set(folder.id, `${parent}${safeSegment(folder.name, "pasta")}/`);
            }
          }
        }

        const { data: rows, error: assetError } = await caller.supabase
          .from("media_assets")
          .select(COLUMNS)
          .in("folder_id", [...paths.keys()])
          .eq("status", "active")
          .limit(MAX_ZIP_FILES + 1);
        if (assetError) return fail(assetError, "Não foi possível preparar a descarga.");
        assets = (rows ?? []) as unknown as AssetRow[];
        for (const asset of assets) folderOf.set(asset.id, paths.get(asset.folder_id ?? "") ?? "");
      } else if (data.virtualFolderId) {
        const { data: folder } = await caller.supabase
          .from("media_virtual_folders")
          .select("name")
          .eq("id", data.virtualFolderId)
          .maybeSingle();
        if (!folder) return { ok: false, message: "Pasta virtual não encontrada." };
        label = folder.name as string;

        const { data: items, error } = await caller.supabase
          .from("media_virtual_folder_items")
          .select("asset_id")
          .eq("virtual_folder_id", data.virtualFolderId)
          .limit(MAX_ZIP_FILES + 1);
        if (error) return fail(error, "Não foi possível preparar a descarga.");

        const ids = (items ?? []).map((item) => item.asset_id as string);
        if (ids.length > 0) {
          const { data: rows, error: assetError } = await caller.supabase
            .from("media_assets")
            .select(COLUMNS)
            .in("id", ids)
            .eq("status", "active");
          if (assetError) return fail(assetError, "Não foi possível preparar a descarga.");
          assets = (rows ?? []) as unknown as AssetRow[];
        }
      }

      const files = assets.flatMap((asset) => {
        const newest = [...(asset.media_versions ?? [])].sort(
          (a, b) => b.version_number - a.version_number,
        )[0];
        return newest ? [{ asset, version: newest }] : [];
      });

      if (files.length === 0) return { ok: false, message: "Não há ficheiros para descarregar." };
      if (files.length > MAX_ZIP_FILES) {
        return {
          ok: false,
          message: `Há ficheiros a mais para um só descarregamento (máximo ${MAX_ZIP_FILES}). Descarregue por partes.`,
        };
      }
      const totalBytes = files.reduce((sum, file) => sum + Number(file.version.size_bytes), 0);
      if (totalBytes > MAX_ZIP_BYTES) {
        return {
          ok: false,
          message: `O total (${formatBytes(totalBytes)}) excede o limite de ${formatBytes(MAX_ZIP_BYTES)}. Descarregue por partes.`,
        };
      }

      const urls = await signUrls(
        caller,
        files.map((file) => file.version.storage_key),
        LINK_SECONDS,
      );

      const used = new Set<string>();
      const entries: DownloadEntry[] = [];
      for (const { asset, version } of files) {
        const url = urls.get(version.storage_key);
        if (!url) continue;
        const name = downloadNameOf({
          originalName: version.original_name,
          title: asset.title,
          mime: version.mime,
        });
        entries.push({
          path: uniquePath(used, `${folderOf.get(asset.id) ?? ""}${name}`),
          url,
          size: Number(version.size_bytes),
        });
      }
      if (entries.length === 0) {
        return { ok: false, message: "Não foi possível obter os ficheiros do armazenamento." };
      }

      return { ok: true, zipName: zipNameOf(label), entries, totalBytes };
    },
  );

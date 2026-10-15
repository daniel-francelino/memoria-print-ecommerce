import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";

import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { mediaPublicStorage } from "@/lib/shared/storage/server";

import {
  openShareSchema,
  shareFileSchema,
  shareZipSchema,
  unlockShareSchema,
} from "./sharing-schemas";
import type { PublicShareFile, PublicShareView, ShareKind } from "./sharing-types";
import { PublicShareState } from "./sharing-types";
import type { DownloadEntry } from "./zip-download";
import { downloadNameOf, safeSegment, uniquePath, zipNameOf } from "./zip-names";
import type { RpcName } from "@/lib/shared/supabase/types";

/**
 * Everything people without an account can do with a share link. None of it uses a session: the
 * database functions validate the secret code (and the password session) themselves, and return
 * only what the link allows; only then does the server sign anything. See
 * docs/partilha-multimedia.md.
 */

/** Short links to pictures on the page; the page refreshes them before they run out. */
const PREVIEW_SECONDS = 300;
const DOWNLOAD_SECONDS = 60;
const ZIP_SECONDS = 900;

const cookieName = (token: string) => `ms_${token.slice(0, 16)}`;
const grantOf = (token: string) => getCookie(cookieName(token)) ?? null;

const callDatabase = async <T>(name: RpcName, args: Record<string, unknown>) => {
  const { data, error } = await getSupabaseAnonClient().rpc(name, args as never);
  if (error) {
    console.error(`[share] ${name} failed:`, error.message);
    return null;
  }
  return data as T;
};

type Raw = { state: PublicShareState } & Record<string, unknown>;

type RawFile = {
  assetId: string;
  title: string;
  originalName: string | null;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  thumbKey: string | null;
  displayKey: string | null;
  storageKey: string;
};

export type OpenShareResult =
  { state: "ok"; view: PublicShareView } | { state: Exclude<PublicShareState, "ok"> };

/** Opens a link (or one of the subfolders of a shared folder). */
export const openShare = createServerFn({ method: "GET" })
  .validator(openShareSchema)
  .handler(async ({ data }): Promise<OpenShareResult> => {
    const storage = mediaPublicStorage();
    if (!storage) return { state: PublicShareState.Unconfigured };

    const raw = await callDatabase<Raw>("resolve_media_share", {
      p_token: data.token,
      p_grant: grantOf(data.token),
      p_folder: data.folder ?? null,
      p_record: data.record ?? false,
    });
    if (!raw) return { state: PublicShareState.Unconfigured };
    if (raw.state !== PublicShareState.Ok) return { state: raw.state };

    const share = raw["share"] as {
      kind: ShareKind;
      name: string;
      message: string | null;
      allowDownload: boolean;
      expiresAt: string | null;
      hasPassword: boolean;
      maxDownloads: number | null;
      downloadCount: number;
    };
    const rawFiles = raw["files"] as RawFile[];

    // A small picture for each file; PDF have none and show an icon.
    const pictureOf = (file: RawFile) =>
      file.thumbKey ?? file.displayKey ?? (file.mime.startsWith("image/") ? file.storageKey : null);
    const urls = await storage.signUrls(rawFiles.map(pictureOf), PREVIEW_SECONDS);

    const files = rawFiles.map((file): PublicShareFile => ({
      assetId: file.assetId,
      title: file.title,
      fileName: downloadNameOf({
        originalName: file.originalName,
        title: file.title,
        mime: file.mime,
      }),
      mime: file.mime,
      sizeBytes: Number(file.sizeBytes),
      width: file.width,
      height: file.height,
      createdAt: file.createdAt,
      thumbUrl: urls.get(pictureOf(file) ?? "") ?? null,
    }));

    return {
      state: PublicShareState.Ok,
      view: {
        ...share,
        trail: raw["trail"] as PublicShareView["trail"],
        folders: raw["folders"] as PublicShareView["folders"],
        files,
        truncated: raw["truncated"] === true,
      },
    };
  });

/** Checks the password of a link and, if right, opens a session (a cookie) for 30 minutes. */
export const unlockShare = createServerFn({ method: "POST" })
  .validator(unlockShareSchema)
  .handler(async ({ data }): Promise<{ state: PublicShareState }> => {
    if (!mediaPublicStorage()) return { state: PublicShareState.Unconfigured };
    const raw = await callDatabase<Raw>("verify_share_password", {
      p_token: data.token,
      p_password: data.password,
    });
    if (!raw) return { state: PublicShareState.Unconfigured };

    const grant = raw["grant"];
    if (raw.state === PublicShareState.Ok && typeof grant === "string") {
      setCookie(cookieName(data.token), grant, {
        httpOnly: true,
        sameSite: "lax",
        secure: import.meta.env.PROD,
        path: "/",
        maxAge: Number(raw["seconds"] ?? 1800),
      });
    }
    return { state: raw.state };
  });

export type ShareFileResult =
  { state: "ok"; url: string; fileName: string } | { state: Exclude<PublicShareState, "ok"> };

/** A short link to preview or download one file of a link (a download counts toward the limit). */
export const getShareFileLink = createServerFn({ method: "POST" })
  .validator(shareFileSchema)
  .handler(async ({ data }): Promise<ShareFileResult> => {
    const storage = mediaPublicStorage();
    if (!storage) return { state: PublicShareState.Unconfigured };

    const raw = await callDatabase<Raw>("access_share_file", {
      p_token: data.token,
      p_grant: grantOf(data.token),
      p_asset: data.assetId,
      p_download: data.mode === "download",
    });
    if (!raw) return { state: PublicShareState.Unconfigured };
    if (raw.state !== PublicShareState.Ok) return { state: raw.state };

    const file = raw["file"] as {
      title: string;
      originalName: string | null;
      mime: string;
      storageKey: string;
      displayKey: string | null;
    };
    const fileName = downloadNameOf({
      originalName: file.originalName,
      title: file.title,
      mime: file.mime,
    });

    const key =
      data.mode === "download" || file.mime === "application/pdf"
        ? file.storageKey
        : (file.displayKey ?? file.storageKey);
    const urls = await storage.signUrls(
      [key],
      data.mode === "download" ? DOWNLOAD_SECONDS : PREVIEW_SECONDS,
      data.mode === "download" ? fileName : undefined,
    );
    const url = urls.get(key);
    return url
      ? { state: PublicShareState.Ok, url, fileName }
      : { state: PublicShareState.Unconfigured };
  });

export type ShareZipResult =
  | { state: "ok"; zipName: string; entries: DownloadEntry[] }
  | { state: Exclude<PublicShareState, "ok"> | "empty" | "too_large" };

/** What goes into the `.zip` of a link, each file with a short link; counts as one download. */
export const getShareZip = createServerFn({ method: "POST" })
  .validator(shareZipSchema)
  .handler(async ({ data }): Promise<ShareZipResult> => {
    const storage = mediaPublicStorage();
    if (!storage) return { state: "unconfigured" };

    const raw = await callDatabase<Raw & { state: PublicShareState | "empty" | "too_large" }>(
      "access_share_zip",
      { p_token: data.token, p_grant: grantOf(data.token), p_folder: data.folder ?? null },
    );
    if (!raw) return { state: "unconfigured" };
    if (raw.state !== PublicShareState.Ok) return { state: raw.state };

    const files = raw["files"] as (Omit<RawFile, "assetId" | "thumbKey" | "displayKey"> & {
      path: string;
    })[];
    const urls = await storage.signUrls(
      files.map((file) => file.storageKey),
      ZIP_SECONDS,
    );

    const used = new Set<string>();
    const entries: DownloadEntry[] = [];
    for (const file of files) {
      const url = urls.get(file.storageKey);
      if (!url) continue;
      const folder = file.path
        .split("/")
        .filter(Boolean)
        .map((part) => safeSegment(part, "pasta"))
        .join("/");
      const name = downloadNameOf({
        originalName: file.originalName,
        title: file.title,
        mime: file.mime,
      });
      entries.push({
        path: uniquePath(used, folder ? `${folder}/${name}` : name),
        url,
        size: Number(file.sizeBytes),
      });
    }
    if (entries.length === 0) return { state: "unconfigured" };

    return {
      state: PublicShareState.Ok,
      zipName: zipNameOf(String(raw["name"] ?? "compartilhamento")),
      entries,
    };
  });

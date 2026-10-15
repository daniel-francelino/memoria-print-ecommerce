import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { isDocumentMime } from "@/lib/shared/media/limits";
import { signUrls } from "@/lib/shared/media/signing";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { getPortalClient } from "@/lib/erp/orders/portal-session";
import { mediaPublicStorage } from "@/lib/shared/storage/server";

import type {
  ArtState,
  PortalArtAnswer,
  PortalArtLine,
  PortalArtResult,
  PortalArtVersion,
  StaffArtVersion,
} from "./art-types";

const id = z.string().uuid();
const token = z.string().min(16).max(128);

// The team -------------------------------------------------------------------

type RawAttachment = {
  mime: string;
  original_name: string | null;
  storage_key: string;
  thumb_key: string | null;
  display_key: string | null;
};

/** Versions of the art of every line of an order, newest first within each line. Needs `orders.view`. */
export const listOrderArt = createServerFn({ method: "POST" })
  .validator(z.object({ orderId: id }))
  .handler(async ({ data }): Promise<Result<{ versions: StaffArtVersion[] }>> => {
    const caller = await requireActionServer("orders.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("order_art_versions")
      .select(
        "id, item_id, number, state, created_at, decided_at, decided_by_name, source, decision_message, order_attachments(mime, original_name, storage_key, thumb_key, display_key)",
      )
      .eq("order_id", data.orderId)
      .order("number", { ascending: false });
    if (error) return fail(error, "Não foi possível carregar a arte.");

    const list = (rows ?? []).map((row) => {
      const raw = row["order_attachments"] as unknown as RawAttachment | RawAttachment[] | null;
      return { row, file: Array.isArray(raw) ? raw[0] : raw };
    });
    const links = await signUrls(
      caller,
      list
        .filter((entry) => entry.file && !isDocumentMime(entry.file.mime))
        .flatMap((entry) => [
          entry.file?.thumb_key,
          entry.file?.display_key,
          entry.file?.storage_key,
        ]),
    );
    const own = (key: string | null | undefined) => (key ? (links.get(key) ?? null) : null);

    return {
      ok: true,
      versions: list.flatMap(({ row, file }): StaffArtVersion[] => {
        if (!file) return [];
        const document = isDocumentMime(file.mime);
        const display = document ? null : (own(file.display_key) ?? own(file.storage_key));
        return [
          {
            id: row["id"] as string,
            itemId: row["item_id"] as string,
            number: row["number"] as number,
            state: row["state"] as ArtState,
            createdAt: row["created_at"] as string,
            decidedAt: row["decided_at"] as string | null,
            decidedBy: row["decided_by_name"] as string | null,
            source: row["source"] as StaffArtVersion["source"],
            message: row["decision_message"] as string | null,
            mime: file.mime,
            fileName: file.original_name,
            thumbUrl: document ? null : (own(file.thumb_key) ?? display),
            displayUrl: display,
          },
        ];
      }),
    };
  });

// The customer -----------------------------------------------------------------

const PORTAL_SECONDS = 300;

type RawPortalVersion = Omit<
  PortalArtVersion,
  "displayUrl" | "thumbUrl" | "fileUrl" | "createdAt"
> & {
  createdAt: string;
  decidedBy: string | null;
  thumbKey: string | null;
  displayKey: string | null;
  storageKey: string;
};
type RawPortalLine = Omit<PortalArtLine, "versions"> & { versions: RawPortalVersion[] };

/**
 * The art the customer can see on the tracking page. No session: the database function validates the
 * secret code and returns the files' keys; only then does the server sign the links (5 minutes).
 */
export const openPortalArt = createServerFn({ method: "POST" })
  .validator(z.object({ token }))
  .handler(async ({ data }): Promise<PortalArtResult | null> => {
    const { data: raw, error } = await getPortalClient(data.token).rpc("resolve_order_art", {
      p_token: data.token,
    });
    if (error) {
      console.error("[order-art] resolve failed:", error.message);
      return null;
    }
    const result = raw as { state: "unavailable" } | { state: "ok"; lines: RawPortalLine[] };
    if (result.state !== "ok") return { state: "unavailable" };

    const storage = mediaPublicStorage();
    const keys = result.lines.flatMap((line) =>
      line.versions.flatMap((version) =>
        isDocumentMime(version.mime)
          ? [version.storageKey]
          : [version.thumbKey, version.displayKey, version.storageKey],
      ),
    );
    const links = storage
      ? await storage.signUrls(keys, PORTAL_SECONDS)
      : new Map<string, string>();
    const own = (key: string | null | undefined) => (key ? (links.get(key) ?? null) : null);

    return {
      state: "ok",
      lines: result.lines.map((line) => ({
        itemId: line.itemId,
        lineNo: line.lineNo,
        name: line.name,
        description: line.description,
        pending: line.pending,
        open: line.open,
        versions: line.versions.map((version): PortalArtVersion => {
          const document = isDocumentMime(version.mime);
          const display = document ? null : (own(version.displayKey) ?? own(version.storageKey));
          return {
            id: version.id,
            number: version.number,
            state: version.state,
            createdAt: version.createdAt,
            decidedAt: version.decidedAt,
            decidedBy: version.decidedBy,
            source: version.source,
            mime: version.mime,
            displayUrl: display,
            thumbUrl: document ? null : (own(version.thumbKey) ?? display),
            fileUrl: own(version.storageKey),
          };
        }),
      })),
    };
  });

const decideSchema = z.object({
  token,
  itemId: id,
  versionId: id,
  kind: z.enum(["approved", "adjustments"]),
  name: z.string().trim().min(1, "Conte como podemos te chamar.").max(60),
  message: z.string().trim().max(2000).optional(),
});

export const decidePortalArt = createServerFn({ method: "POST" })
  .validator(decideSchema)
  .handler(async ({ data }): Promise<PortalArtAnswer | null> => {
    const { data: answer, error } = await getPortalClient(data.token).rpc("decide_order_art", {
      p_token: data.token,
      p_item: data.itemId,
      p_version: data.versionId,
      p_kind: data.kind,
      p_name: data.name,
      p_message: data.message ?? null,
    });
    if (error) {
      console.error("[order-art] decide failed:", error.message);
      return null;
    }
    return answer as PortalArtAnswer;
  });

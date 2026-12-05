import { describe, expect, it, vi } from "vitest";
import {
  purgeSupportAttachments,
  SUPPORT_PURGE_UNAVAILABLE_REASON,
} from "@/lib/shared/jobs/support-purge";
import * as loggerModule from "@/lib/shared/logger";
import type { ServerStorage } from "@/lib/shared/storage/types";

const storageOf = (ok: boolean) => {
  const remove = vi.fn(async (_paths: (string | null | undefined)[]) =>
    ok ? { ok: true as const } : { ok: false as const, message: "x" },
  );
  const storage: ServerStorage = {
    createUploadTarget: async () => null,
    signUrls: async () => new Map(),
    stat: async () => null,
    download: async () => null,
    readRange: async () => null,
    remove,
  };
  return { storage, remove };
};

describe("purgeSupportAttachments", () => {
  it("does nothing without storage and logs a constant reason", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const rpc = vi.fn();
    expect(await purgeSupportAttachments(rpc, null, new AbortController().signal)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledWith("support-purge", SUPPORT_PURGE_UNAVAILABLE_REASON);
    spy.mockRestore();
  });

  it("removes listed objects then marks them done", async () => {
    const { storage, remove } = storageOf(true);
    const rpc = vi.fn(async (name: string) =>
      name === "support_attachments_purge_list" ? { status: "ok", paths: ["support/a.png"] } : 1,
    );
    expect(await purgeSupportAttachments(rpc, storage, new AbortController().signal)).toBe(1);
    expect(remove).toHaveBeenCalledWith(["support/a.png"]);
    expect(rpc).toHaveBeenLastCalledWith("support_attachments_purge_done", {
      p_paths: ["support/a.png"],
    });
  });

  it("keeps the rows, counts the attempt and does not throw when removal fails", async () => {
    const { storage } = storageOf(false);
    const rpc = vi.fn(async () => ({ status: "ok", paths: ["support/a.png"] }));
    expect(await purgeSupportAttachments(rpc, storage, new AbortController().signal)).toBe(0);
    expect(rpc).toHaveBeenLastCalledWith("support_attachments_purge_failed", {
      p_paths: ["support/a.png"],
    });
    expect(rpc).not.toHaveBeenCalledWith("support_attachments_purge_done", expect.anything());
  });

  it("skips one persistently failing path and still purges the rest", async () => {
    const remove = vi.fn(async (paths: (string | null | undefined)[]) =>
      paths.includes("support/bad.png")
        ? { ok: false as const, message: "x" }
        : { ok: true as const },
    );
    const storage: ServerStorage = { ...storageOf(true).storage, remove };
    const rpc = vi.fn(async (name: string) =>
      name === "support_attachments_purge_list"
        ? { status: "ok", paths: ["support/bad.png", "support/good.png"] }
        : 1,
    );
    expect(await purgeSupportAttachments(rpc, storage, new AbortController().signal)).toBe(1);
    expect(rpc).toHaveBeenCalledWith("support_attachments_purge_done", {
      p_paths: ["support/good.png"],
    });
    expect(rpc).toHaveBeenCalledWith("support_attachments_purge_failed", {
      p_paths: ["support/bad.png"],
    });
  });
});

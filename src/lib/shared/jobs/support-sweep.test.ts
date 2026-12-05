import { describe, expect, it, vi } from "vitest";
import {
  SUPPORT_ORPHAN_BATCH,
  SUPPORT_ORPHAN_MAX_REMOVALS,
  SUPPORT_ORPHAN_MIN_AGE_MS,
  SUPPORT_ORPHAN_SAFETY_MARGIN_MS,
  SUPPORT_SWEEP_UNAVAILABLE_REASON,
  sweepOrphanSupportUploads,
} from "@/lib/shared/jobs/support-sweep";
import * as loggerModule from "@/lib/shared/logger";
import type { ServerStorage, StorageListing } from "@/lib/shared/storage/types";

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;
const pathOf = (n: number) =>
  `support/${n.toString(16).padStart(8, "0")}-0000-0000-0000-000000000000.png`;
const signal = () => new AbortController().signal;

const storageOf = (objects: StorageListing[] | null, removeOk = true) => {
  const remove = vi.fn(async (_paths: (string | null | undefined)[]) =>
    removeOk ? { ok: true as const } : { ok: false as const, message: "x" },
  );
  const list = vi.fn(async (_prefix: string) => (objects ? { objects, truncated: false } : null));
  const storage: ServerStorage = {
    createUploadTarget: async () => null,
    signUrls: async () => new Map(),
    stat: async () => null,
    download: async () => null,
    readRange: async () => null,
    list,
    remove,
  };
  return { storage, remove, list };
};

const echo = vi.fn(async (_name: string, args: Record<string, unknown>) => ({
  status: "ok",
  paths: args["p_paths"],
}));

describe("sweepOrphanSupportUploads", () => {
  it("does nothing without storage and logs a constant reason", async () => {
    const spy = vi.spyOn(loggerModule, "logError").mockImplementation(() => undefined);
    const rpc = vi.fn();
    expect(await sweepOrphanSupportUploads(rpc, null, signal(), () => NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledWith("support-sweep", SUPPORT_SWEEP_UNAVAILABLE_REASON);
    spy.mockRestore();
  });

  it("does nothing without listing support", async () => {
    const rpc = vi.fn();
    const { storage } = storageOf([]);
    delete (storage as { list?: unknown }).list;
    expect(await sweepOrphanSupportUploads(rpc, storage, signal(), () => NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when the listing fails", async () => {
    const rpc = vi.fn();
    const { storage, remove } = storageOf(null);
    expect(await sweepOrphanSupportUploads(rpc, storage, signal(), () => NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("never offers objects younger than the age floor plus margin, or without a date", async () => {
    const floor = SUPPORT_ORPHAN_MIN_AGE_MS + SUPPORT_ORPHAN_SAFETY_MARGIN_MS;
    const { storage, remove, list } = storageOf([
      { key: pathOf(1), size: 1, modifiedAt: NOW - floor },
      { key: pathOf(2), size: 1, modifiedAt: NOW - floor + 1 },
      { key: pathOf(3), size: 1, modifiedAt: NOW - 24 * HOUR },
      { key: pathOf(4), size: 1 },
      { key: "support/not-a-support-object.txt", size: 1, modifiedAt: NOW - 100 * HOUR },
    ]);
    const rpc = vi.fn(echo);
    expect(await sweepOrphanSupportUploads(rpc, storage, signal(), () => NOW)).toBe(1);
    expect(list).toHaveBeenCalledWith("support/");
    expect(rpc).toHaveBeenCalledWith("support_attachments_unreferenced", {
      p_paths: [pathOf(1)],
    });
    expect(remove).toHaveBeenCalledWith([pathOf(1)]);
  });

  it("removes only what the database reports as unreferenced", async () => {
    const old = NOW - 48 * HOUR;
    const { storage, remove } = storageOf([
      { key: pathOf(1), size: 1, modifiedAt: old },
      { key: pathOf(2), size: 1, modifiedAt: old },
    ]);
    const rpc = vi.fn(async () => ({ status: "ok", paths: [pathOf(2)] }));
    expect(await sweepOrphanSupportUploads(rpc, storage, signal(), () => NOW)).toBe(1);
    expect(remove).toHaveBeenCalledWith([pathOf(2)]);
  });

  it("removes nothing when the database answer is not ok", async () => {
    const { storage, remove } = storageOf([
      { key: pathOf(1), size: 1, modifiedAt: NOW - 48 * HOUR },
    ]);
    const rpc = vi.fn(async () => ({ status: "invalid" }));
    expect(await sweepOrphanSupportUploads(rpc, storage, signal(), () => NOW)).toBe(0);
    expect(remove).not.toHaveBeenCalled();
  });

  it("does not count a failed removal and does not throw", async () => {
    const { storage } = storageOf(
      [{ key: pathOf(1), size: 1, modifiedAt: NOW - 48 * HOUR }],
      false,
    );
    expect(await sweepOrphanSupportUploads(vi.fn(echo), storage, signal(), () => NOW)).toBe(0);
  });

  it("works in batches and caps one run", async () => {
    const objects = Array.from({ length: SUPPORT_ORPHAN_MAX_REMOVALS + 50 }, (_, i) => ({
      key: pathOf(i),
      size: 1,
      modifiedAt: NOW - 48 * HOUR,
    }));
    const { storage, remove } = storageOf(objects);
    const rpc = vi.fn(echo);
    expect(await sweepOrphanSupportUploads(rpc, storage, signal(), () => NOW)).toBe(
      SUPPORT_ORPHAN_MAX_REMOVALS,
    );
    expect(rpc).toHaveBeenCalledTimes(SUPPORT_ORPHAN_MAX_REMOVALS / SUPPORT_ORPHAN_BATCH);
    expect(remove).toHaveBeenCalledTimes(SUPPORT_ORPHAN_MAX_REMOVALS / SUPPORT_ORPHAN_BATCH);
  });

  it("stops when aborted", async () => {
    const { storage, remove } = storageOf([
      { key: pathOf(1), size: 1, modifiedAt: NOW - 48 * HOUR },
    ]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      sweepOrphanSupportUploads(vi.fn(echo), storage, controller.signal, () => NOW),
    ).rejects.toThrow();
    expect(remove).not.toHaveBeenCalled();
  });
});

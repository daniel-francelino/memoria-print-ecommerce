import { describe, expect, it } from "vitest";
import {
  detectStaffImageMime,
  pickStaffImages,
  SupportUploadFailure,
  uploadStaffImages,
  type StaffUploadDeps,
  type StaffUploadFile,
} from "./support-admin-upload";
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SupportMime,
} from "./support-types";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const ID = "11111111-2222-4333-8444-555555555555";

const fileOf = (bytes: number[], name = "foto.png"): StaffUploadFile => ({
  name,
  size: bytes.length,
  read: async () => new Uint8Array(bytes),
});

const makeDeps = (failAt = -1) => {
  const state = { puts: [] as string[], removed: [] as string[][], n: 0 };
  const deps: StaffUploadDeps = {
    newId: () => `${ID.slice(0, -1)}${state.n++}`,
    put: async (path) => {
      if (state.puts.length === failAt) return false;
      state.puts.push(path);
      return true;
    },
    remove: async (paths) => {
      state.removed.push(paths);
    },
  };
  return { deps, state };
};

describe("detectStaffImageMime", () => {
  it("detects png, jpeg and webp by magic bytes", () => {
    expect(detectStaffImageMime(new Uint8Array(PNG))).toBe(SupportMime.Png);
    expect(detectStaffImageMime(new Uint8Array(JPEG))).toBe(SupportMime.Jpeg);
    expect(detectStaffImageMime(new Uint8Array(WEBP))).toBe(SupportMime.Webp);
  });

  it("rejects html, gif and truncated data", () => {
    expect(detectStaffImageMime(new TextEncoder().encode("<svg></svg>"))).toBeNull();
    expect(detectStaffImageMime(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(detectStaffImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46]))).toBeNull();
    expect(detectStaffImageMime(new Uint8Array())).toBeNull();
  });
});

describe("uploadStaffImages", () => {
  it("returns an empty list without files", async () => {
    const { deps } = makeDeps();
    expect(await uploadStaffImages(deps, [])).toEqual({ ok: true, attachments: [] });
  });

  it("stores valid images under the support prefix with detected mime", async () => {
    const { deps, state } = makeDeps();
    const result = await uploadStaffImages(deps, [fileOf(PNG), fileOf(JPEG, "a.jpg")]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attachments.map((item) => item.mime)).toEqual([
      SupportMime.Png,
      SupportMime.Jpeg,
    ]);
    expect(state.puts.every((path) => path.startsWith("support/"))).toBe(true);
  });

  it("trusts the bytes, not the file name", async () => {
    const { deps } = makeDeps();
    const result = await uploadStaffImages(deps, [fileOf(JPEG, "fake.png")]);
    expect(result.ok && result.attachments[0]?.mime).toBe(SupportMime.Jpeg);
  });

  it("rejects non-image content before storing anything", async () => {
    const { deps, state } = makeDeps();
    const html = Array.from(new TextEncoder().encode("<script>x</script>"));
    const result = await uploadStaffImages(deps, [fileOf(PNG), fileOf(html, "a.png")]);
    expect(result).toEqual({ ok: false, reason: SupportUploadFailure.Mime });
    expect(state.puts).toEqual([]);
  });

  it("rejects too many files", async () => {
    const { deps } = makeDeps();
    const files = Array.from({ length: SUPPORT_ATTACHMENT_MAX_COUNT + 1 }, () => fileOf(PNG));
    expect(await uploadStaffImages(deps, files)).toEqual({
      ok: false,
      reason: SupportUploadFailure.Count,
    });
  });

  it("rejects empty and oversized files", async () => {
    const { deps } = makeDeps();
    const big: StaffUploadFile = {
      name: "big.png",
      size: SUPPORT_ATTACHMENT_MAX_BYTES + 1,
      read: async () => new Uint8Array(PNG),
    };
    const empty: StaffUploadFile = { name: "e.png", size: 0, read: async () => new Uint8Array() };
    expect(await uploadStaffImages(deps, [big])).toEqual({
      ok: false,
      reason: SupportUploadFailure.Size,
    });
    expect(await uploadStaffImages(deps, [empty])).toEqual({
      ok: false,
      reason: SupportUploadFailure.Size,
    });
  });

  it("rejects when the real byte length exceeds the limit despite the declared size", async () => {
    const { deps } = makeDeps();
    const lying: StaffUploadFile = {
      name: "x.png",
      size: 10,
      read: async () => new Uint8Array(SUPPORT_ATTACHMENT_MAX_BYTES + 1).fill(0x89),
    };
    expect(await uploadStaffImages(deps, [lying])).toEqual({
      ok: false,
      reason: SupportUploadFailure.Size,
    });
  });

  it("removes already stored objects when a later put fails", async () => {
    const { deps, state } = makeDeps(1);
    const result = await uploadStaffImages(deps, [fileOf(PNG), fileOf(JPEG)]);
    expect(result).toEqual({ ok: false, reason: SupportUploadFailure.Unavailable });
    expect(state.removed).toHaveLength(1);
    expect(state.removed[0]).toHaveLength(2);
    expect(state.removed[0]?.[0]).toBe(state.puts[0]);
  });
});

describe("pickStaffImages", () => {
  const image = (type: string, size = 100) => ({ type, size });

  it("accepts allowed images up to the count limit", () => {
    const result = pickStaffImages(1, [
      image("image/png"),
      image("image/jpeg"),
      image("image/webp"),
    ]);
    expect(result.accepted).toHaveLength(SUPPORT_ATTACHMENT_MAX_COUNT - 1);
    expect(result.rejection).toBe(SupportUploadFailure.Count);
  });

  it("flags unsupported types and sizes", () => {
    expect(pickStaffImages(0, [image("image/gif")])).toEqual({
      accepted: [],
      rejection: SupportUploadFailure.Mime,
    });
    expect(pickStaffImages(0, [image("image/png", SUPPORT_ATTACHMENT_MAX_BYTES + 1)])).toEqual({
      accepted: [],
      rejection: SupportUploadFailure.Size,
    });
  });

  it("has no rejection when everything fits", () => {
    expect(pickStaffImages(0, [image("image/png")]).rejection).toBeNull();
  });
});

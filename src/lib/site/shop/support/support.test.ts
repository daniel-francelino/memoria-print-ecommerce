import { describe, expect, it, vi } from "vitest";
import {
  detectSupportMime,
  prepareSupportAttachments,
  type SupportUploadDeps,
  type SupportUploadFile,
} from "@/lib/site/shop/support/support-attachments";
import { pickSupportImages } from "@/lib/site/shop/support/support-client";
import {
  SupportFailure,
  SupportFormField,
  supportFailureOfStatus,
} from "@/lib/site/shop/support/support-outcome";
import { parseSupportNewSearch, supportThreadPath } from "@/lib/site/shop/support/support-paths";
import {
  runCloseSupportTicket,
  runCreateSupportTicket,
  runGetSupportAttachmentUrl,
  runListSupportTickets,
  runReplySupportTicket,
  type SupportDeps,
} from "@/lib/site/shop/support/support";
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SupportMime,
  SupportRpcStatus,
} from "@/lib/site/support/support-types";

const ATTACHMENT_ID = "11111111-1111-4111-8111-111111111111";
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 9]);
const PDF = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

const fileOf = (bytes: Uint8Array, name = "a.png", size = bytes.byteLength): SupportUploadFile => ({
  name,
  size,
  read: async () => bytes,
});

const uploadDeps = (put = true) => {
  let counter = 0;
  const remove = vi.fn(async (_paths: string[]) => undefined);
  const deps: SupportUploadDeps = {
    newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
    put: vi.fn(async () => put),
    remove,
  };
  return { deps, remove };
};

const build = (answer: unknown, allow: (key: string) => boolean = () => true, put = true) => {
  const upload = uploadDeps(put);
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const allowed = vi.fn(async (key: string) => allow(key));
  const fail = vi.fn();
  const deps: SupportDeps = {
    rpc,
    allowed,
    hmac: async (value) => `h(${value})`,
    tokenHash: async (value) => `t(${value})`,
    fail,
    upload: upload.deps,
    signUrl: vi.fn(async (path: string) => `https://signed.test/${path}`),
  };
  return { deps, rpc, allowed, fail, remove: upload.remove };
};

const fields = {
  [SupportFormField.Category]: "other",
  [SupportFormField.Subject]: "Hello there",
  [SupportFormField.Body]: "A message",
  [SupportFormField.Website]: "",
};

describe("magic bytes", () => {
  it("detects jpeg, png and webp and rejects others", () => {
    expect(detectSupportMime(PNG)).toBe(SupportMime.Png);
    expect(detectSupportMime(JPEG)).toBe(SupportMime.Jpeg);
    expect(detectSupportMime(WEBP)).toBe(SupportMime.Webp);
    expect(detectSupportMime(PDF)).toBeNull();
    expect(detectSupportMime(new Uint8Array())).toBeNull();
    expect(
      detectSupportMime(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41])),
    ).toBeNull();
  });
});

describe("prepareSupportAttachments", () => {
  it("uploads valid images under a server-made path and mime from the bytes", async () => {
    const { deps } = uploadDeps();
    const result = await prepareSupportAttachments(deps, [fileOf(PNG, "x.jpg"), fileOf(JPEG)]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attachments.map((item) => item.mime)).toEqual([
      SupportMime.Png,
      SupportMime.Jpeg,
    ]);
    expect(result.paths[0]).toMatch(/^support\/.+\.png$/);
    expect(result.attachments[0]?.name).toBe("x.jpg");
  });

  it("rejects a file by bytes even when the name says image", async () => {
    const { deps } = uploadDeps();
    const result = await prepareSupportAttachments(deps, [fileOf(PDF, "evil.png")]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.AttachmentMime });
    expect(deps.put).not.toHaveBeenCalled();
  });

  it("caps the count and the size before reading", async () => {
    const { deps } = uploadDeps();
    const four = [fileOf(PNG), fileOf(PNG), fileOf(PNG), fileOf(PNG)];
    expect(await prepareSupportAttachments(deps, four)).toEqual({
      ok: false,
      reason: SupportFailure.AttachmentCount,
    });
    const big = fileOf(PNG, "b.png", SUPPORT_ATTACHMENT_MAX_BYTES + 1);
    expect(await prepareSupportAttachments(deps, [big])).toEqual({
      ok: false,
      reason: SupportFailure.AttachmentSize,
    });
  });

  it("rejects when the real size exceeds the declared one", async () => {
    const { deps } = uploadDeps();
    const bytes = new Uint8Array(SUPPORT_ATTACHMENT_MAX_BYTES + 1);
    bytes.set(PNG);
    expect(await prepareSupportAttachments(deps, [fileOf(bytes, "b.png", 10)])).toEqual({
      ok: false,
      reason: SupportFailure.AttachmentSize,
    });
  });

  it("removes what was uploaded when a later upload fails", async () => {
    const remove = vi.fn(async () => undefined);
    let calls = 0;
    const deps: SupportUploadDeps = {
      newId: () => `00000000-0000-4000-8000-00000000000${++calls}`,
      put: async () => calls < 2,
      remove,
    };
    const result = await prepareSupportAttachments(deps, [fileOf(PNG), fileOf(JPEG)]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.AttachmentUnavailable });
    expect(remove).toHaveBeenCalledWith([
      expect.stringMatching(/\.png$/),
      expect.stringMatching(/\.jpg$/),
    ]);
  });
});

describe("pickSupportImages", () => {
  it("accepts allowed images up to the cap and reports the first rejection", () => {
    const ok = { type: "image/png", size: 10 };
    expect(pickSupportImages(0, [ok, ok]).accepted).toHaveLength(2);
    expect(pickSupportImages(2, [ok, ok])).toMatchObject({
      rejection: SupportFailure.AttachmentCount,
    });
    expect(pickSupportImages(0, [{ type: "image/gif", size: 10 }]).rejection).toBe(
      SupportFailure.AttachmentMime,
    );
    expect(
      pickSupportImages(0, [{ type: "image/png", size: SUPPORT_ATTACHMENT_MAX_BYTES + 1 }])
        .rejection,
    ).toBe(SupportFailure.AttachmentSize);
  });
});

describe("status mapping", () => {
  it("maps each answer status to a neutral failure", () => {
    expect(supportFailureOfStatus(SupportRpcStatus.None)).toBe(SupportFailure.SignedOut);
    expect(supportFailureOfStatus(SupportRpcStatus.NotFound)).toBe(SupportFailure.NotFound);
    expect(supportFailureOfStatus(SupportRpcStatus.Limit)).toBe(SupportFailure.Limit);
    expect(supportFailureOfStatus(SupportRpcStatus.MessageLimit)).toBe(SupportFailure.MessageLimit);
    expect(supportFailureOfStatus(SupportRpcStatus.AttachmentLimit)).toBe(
      SupportFailure.AttachmentLimit,
    );
    expect(supportFailureOfStatus(SupportRpcStatus.Expired)).toBe(SupportFailure.Expired);
    expect(supportFailureOfStatus("weird")).toBe(SupportFailure.Unavailable);
  });
});

describe("search and paths", () => {
  it("keeps only valid params", () => {
    expect(parseSupportNewSearch({ order: " ABC-1 ", category: "order" })).toEqual({
      order: "ABC-1",
      category: "order",
    });
    expect(parseSupportNewSearch({ order: "<script>", category: "x", kind: "access" })).toEqual({});
    expect(parseSupportNewSearch({ category: "data_request", kind: "access" })).toEqual({
      category: "data_request",
      kind: "access",
    });
    expect(supportThreadPath("es", 12)).toBe("/es/cuenta/soporte/12");
  });
});

describe("runCreateSupportTicket", () => {
  const ip = "ip1";

  it("fails signed out without any call", async () => {
    const { deps, rpc, allowed } = build({ status: "ok", number: 1 });
    expect(await runCreateSupportTicket(deps, ip, null, fields, [])).toEqual({
      ok: false,
      reason: SupportFailure.SignedOut,
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(allowed).not.toHaveBeenCalled();
  });

  it("creates and passes attachments metadata, hashed token and no paths in the result", async () => {
    const { deps, rpc } = build({ status: "ok", number: 7 });
    const result = await runCreateSupportTicket(deps, ip, "tok", fields, [fileOf(PNG)]);
    expect(result).toEqual({ ok: true, number: 7 });
    const [name, args] = rpc.mock.calls[0] ?? [];
    expect(name).toBe("customer_support_create");
    expect(args?.["p_token_hash"]).toBe("t(tok)");
    expect(args?.["p_attachments"]).toHaveLength(1);
    expect(args?.["p_request_kind"]).toBeNull();
  });

  it("honeypot returns a silent success and stores nothing", async () => {
    const { deps, rpc, allowed } = build({ status: "ok", number: 1 });
    const result = await runCreateSupportTicket(
      deps,
      ip,
      "tok",
      { ...fields, [SupportFormField.Website]: "http://spam" },
      [fileOf(PNG)],
    );
    expect(result).toEqual({ ok: true, number: null });
    expect(rpc).not.toHaveBeenCalled();
    expect(allowed).not.toHaveBeenCalled();
    expect(deps.upload.put).not.toHaveBeenCalled();
  });

  it("blocks by ip and by account limit before uploading", async () => {
    const byIp = build({ status: "ok", number: 1 }, (key) => !key.includes(":ip:"));
    expect(await runCreateSupportTicket(byIp.deps, ip, "tok", fields, [fileOf(PNG)])).toEqual({
      ok: false,
      reason: SupportFailure.RateLimited,
    });
    const byAccount = build({ status: "ok", number: 1 }, (key) => !key.includes(":acct:"));
    expect(await runCreateSupportTicket(byAccount.deps, ip, "tok", fields, [fileOf(PNG)])).toEqual({
      ok: false,
      reason: SupportFailure.RateLimited,
    });
    const byDay = build({ status: "ok", number: 1 }, (key) => !key.includes(":day:"));
    expect((await runCreateSupportTicket(byDay.deps, ip, "tok", fields, [])).ok).toBe(false);
    expect(byIp.deps.upload.put).not.toHaveBeenCalled();
    expect(byIp.rpc).not.toHaveBeenCalled();
  });

  it("rejects an invalid schema (data request without kind, unknown key sent as kind)", async () => {
    const { deps, rpc } = build({ status: "ok", number: 1 });
    const result = await runCreateSupportTicket(
      deps,
      ip,
      "tok",
      { ...fields, [SupportFormField.Category]: "data_request" },
      [],
    );
    expect(result).toEqual({ ok: false, reason: SupportFailure.Invalid });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deletes the uploaded objects when the rpc answers a failure", async () => {
    const { deps, remove } = build({ status: "limit" });
    const result = await runCreateSupportTicket(deps, ip, "tok", fields, [fileOf(PNG)]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.Limit });
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.calls[0]?.[0]).toHaveLength(1);
  });

  it("keeps the uploaded objects and stays neutral when the rpc outcome is unknown", async () => {
    const { deps, remove, fail } = build(new Error("boom with body text"));
    const result = await runCreateSupportTicket(deps, ip, "tok", fields, [fileOf(PNG)]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.Unavailable });
    expect(remove).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledWith(SupportFailure.Unavailable);
    expect(JSON.stringify(fail.mock.calls)).not.toContain("boom");
  });

  it("keeps the uploaded objects when the answer is malformed", async () => {
    const { deps, remove } = build({ nonsense: true });
    const result = await runCreateSupportTicket(deps, ip, "tok", fields, [fileOf(PNG)]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.Unavailable });
    expect(remove).not.toHaveBeenCalled();
  });

  it("rejects an original file name with bidi characters before uploading", async () => {
    const { deps, rpc } = build({ status: "ok", number: 1 });
    const bad = { ...fileOf(PNG), name: "photo‮gnp.exe" };
    const result = await runCreateSupportTicket(deps, ip, "tok", fields, [bad]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.Invalid });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not call the rpc when an attachment is invalid", async () => {
    const { deps, rpc } = build({ status: "ok", number: 1 });
    const result = await runCreateSupportTicket(deps, ip, "tok", fields, [fileOf(PDF)]);
    expect(result).toEqual({ ok: false, reason: SupportFailure.AttachmentMime });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("runReplySupportTicket", () => {
  const replyFields = { ...fields, [SupportFormField.Number]: "5" };

  it("replies and honours the honeypot", async () => {
    const { deps, rpc } = build({ status: "ok" });
    expect(await runReplySupportTicket(deps, "ip", "tok", replyFields, [])).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    const spam = build({ status: "ok" });
    expect(
      await runReplySupportTicket(
        spam.deps,
        "ip",
        "tok",
        { ...replyFields, [SupportFormField.Website]: "x" },
        [],
      ),
    ).toEqual({ ok: true });
    expect(spam.rpc).not.toHaveBeenCalled();
  });

  it("maps expired and cleans uploads", async () => {
    const { deps, remove } = build({ status: "expired" });
    expect(await runReplySupportTicket(deps, "ip", "tok", replyFields, [fileOf(JPEG)])).toEqual({
      ok: false,
      reason: SupportFailure.Expired,
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("rejects a bad ticket number", async () => {
    const { deps, rpc } = build({ status: "ok" });
    expect(
      await runReplySupportTicket(
        deps,
        "ip",
        "tok",
        { ...replyFields, [SupportFormField.Number]: "abc" },
        [],
      ),
    ).toEqual({ ok: false, reason: SupportFailure.Invalid });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("close, list and attachment url", () => {
  it("closes and maps not found", async () => {
    expect(
      (await runCloseSupportTicket(build({ status: "ok" }).deps, "ip", "tok", { number: 1 })).ok,
    ).toBe(true);
    expect(
      await runCloseSupportTicket(build({ status: "not_found" }).deps, "ip", "tok", { number: 1 }),
    ).toEqual({ ok: false, reason: SupportFailure.NotFound });
  });

  it("lists with the page size and rate limits reads", async () => {
    const { deps, rpc } = build({ status: "ok", items: [], next: null });
    expect(await runListSupportTickets(deps, "ip", "tok", {})).toEqual({
      ok: true,
      items: [],
      next: null,
    });
    expect(rpc).toHaveBeenCalledWith("customer_support_list", {
      p_token_hash: "t(tok)",
      p_cursor: null,
      p_limit: 20,
    });
    const limited = build({ status: "ok", items: [], next: null }, () => false);
    expect(await runListSupportTickets(limited.deps, "ip", "tok", {})).toEqual({
      ok: false,
      reason: SupportFailure.RateLimited,
    });
  });

  it("signs a short-lived url and never returns the path", async () => {
    const answer = {
      status: "ok",
      path: `support/${ATTACHMENT_ID}.png`,
      mime: "image/png",
      sizeBytes: 10,
      name: "a.png",
    };
    const { deps } = build(answer);
    const result = await runGetSupportAttachmentUrl(deps, "ip", "tok", {
      number: 1,
      attachmentId: ATTACHMENT_ID,
    });
    expect(result).toEqual({
      ok: true,
      url: `https://signed.test/support/${ATTACHMENT_ID}.png`,
      mime: "image/png",
      name: "a.png",
    });
    expect(deps.signUrl).toHaveBeenCalledWith(`support/${ATTACHMENT_ID}.png`, 300);
    expect(Object.keys(result)).not.toContain("path");
  });

  it("answers not found for a foreign attachment without signing", async () => {
    const { deps } = build({ status: "not_found" });
    expect(
      await runGetSupportAttachmentUrl(deps, "ip", "tok", {
        number: 1,
        attachmentId: ATTACHMENT_ID,
      }),
    ).toEqual({ ok: false, reason: SupportFailure.NotFound });
    expect(deps.signUrl).not.toHaveBeenCalled();
  });
});

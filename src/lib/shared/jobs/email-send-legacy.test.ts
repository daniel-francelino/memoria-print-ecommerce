import { describe, expect, it } from "vitest";
import { withCurrentOrderKey } from "@/lib/shared/jobs/email-send";

describe("withCurrentOrderKey", () => {
  it("maps the legacy orderNumber key of already queued jobs to orderCode", () => {
    expect(withCurrentOrderKey({ template: "x", orderNumber: "OS 2026-001" })).toEqual({
      template: "x",
      orderCode: "OS 2026-001",
    });
  });

  it("keeps a payload that already has orderCode", () => {
    const payload = { template: "x", orderCode: "MP-ABCD-EFGH" };
    expect(withCurrentOrderKey(payload)).toBe(payload);
  });

  it("leaves payloads without any order key and non objects untouched", () => {
    const payload = { template: "x" };
    expect(withCurrentOrderKey(payload)).toBe(payload);
    expect(withCurrentOrderKey(null)).toBeNull();
  });
});

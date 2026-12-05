import { describe, expect, it } from "vitest";
import {
  SUPPORT_FORM_MAX_BYTES,
  isOversizedFormRequest,
} from "@/lib/site/support/support-body-limit";
import { SUPPORT_ATTACHMENT_MAX_BYTES } from "@/lib/site/support/support-types";

const MULTIPART = "multipart/form-data; boundary=x";

describe("isOversizedFormRequest", () => {
  it("allows the sum of the attachment limits plus overhead", () => {
    expect(SUPPORT_FORM_MAX_BYTES).toBeGreaterThan(3 * SUPPORT_ATTACHMENT_MAX_BYTES);
    expect(isOversizedFormRequest(MULTIPART, String(SUPPORT_FORM_MAX_BYTES))).toBe(false);
  });

  it("rejects a larger, missing or malformed length", () => {
    expect(isOversizedFormRequest(MULTIPART, String(SUPPORT_FORM_MAX_BYTES + 1))).toBe(true);
    expect(isOversizedFormRequest(MULTIPART, null)).toBe(true);
    expect(isOversizedFormRequest(MULTIPART, "abc")).toBe(true);
    expect(isOversizedFormRequest(MULTIPART, "-1")).toBe(true);
  });

  it("ignores requests that are not forms", () => {
    expect(isOversizedFormRequest("application/json", "999999999")).toBe(false);
    expect(isOversizedFormRequest(null, null)).toBe(false);
  });
});

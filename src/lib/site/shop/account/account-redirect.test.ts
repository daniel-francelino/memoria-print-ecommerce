import { describe, expect, it } from "vitest";
import { redirectLocation } from "./account-redirect";

describe("redirectLocation", () => {
  it("uses the configured origin", () => {
    expect(redirectLocation("https://shop.example", "/account")).toBe(
      "https://shop.example/account",
    );
  });

  it("stays relative when no origin is configured", () => {
    expect(redirectLocation(null, "/account")).toBe("/account");
  });
});

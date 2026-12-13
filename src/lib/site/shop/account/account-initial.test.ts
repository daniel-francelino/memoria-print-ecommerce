import { describe, expect, it } from "vitest";
import { emailInitialOf } from "@/lib/site/shop/account/account-initial";

describe("emailInitialOf", () => {
  it("uppercases the first character of the e-mail", () => {
    expect(emailInitialOf("maria@example.com")).toBe("M");
    expect(emailInitialOf("1abc@example.com")).toBe("1");
  });

  it("ignores surrounding spaces and keeps whole characters", () => {
    expect(emailInitialOf("  ana@example.com")).toBe("A");
    expect(emailInitialOf("\u{1F600}x@example.com")).toBe("\u{1F600}");
  });

  it("falls back when there is nothing to show", () => {
    expect(emailInitialOf("")).toBe("?");
    expect(emailInitialOf("   ")).toBe("?");
  });
});

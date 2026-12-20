import { describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());

vi.mock("@/lib/shared/stored", () => ({
  readStoredText: (key: string) => store.get(key) ?? null,
  writeStoredText: (key: string, value: string) => void store.set(key, value),
}));

import { readDismissed, writeDismissed } from "./session-dismiss";

describe("session dismiss", () => {
  it("is not dismissed without a window", () => {
    expect(readDismissed("k")).toBe(false);
    expect(() => writeDismissed("k")).not.toThrow();
    expect(store.size).toBe(0);
  });

  it("is dismissed after write, per key", () => {
    vi.stubGlobal("window", {});
    expect(readDismissed("k")).toBe(false);
    writeDismissed("k");
    expect(readDismissed("k")).toBe(true);
    expect(readDismissed("other")).toBe(false);
    vi.unstubAllGlobals();
  });
});

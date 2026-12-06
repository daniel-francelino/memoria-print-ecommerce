import { afterEach, describe, expect, it, vi } from "vitest";
import { runInBackground } from "./background.server";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("runInBackground", () => {
  it("returns synchronously without awaiting a never-resolving task", () => {
    const task = vi.fn(() => new Promise<never>(() => undefined));
    expect(runInBackground(task)).toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("hands a promise to waitUntil that settles within the budget", async () => {
    let handed: Promise<unknown> | undefined;
    const host = {
      waitUntil(promise: Promise<unknown>) {
        handed = promise;
      },
    };
    runInBackground(() => new Promise<never>(() => undefined), host, 5);
    expect(handed).toBeInstanceOf(Promise);
    await expect(handed).resolves.toBeUndefined();
  });

  it("calls waitUntil with the host as this", () => {
    const seen: unknown[] = [];
    const host = {
      waitUntil(this: unknown) {
        seen.push(this);
      },
    };
    runInBackground(async () => undefined, host);
    expect(seen[0]).toBe(host);
  });

  it("uses the detached fallback when waitUntil is missing", async () => {
    const task = vi.fn(async () => undefined);
    runInBackground(task, {});
    runInBackground(task, null);
    runInBackground(task);
    await Promise.resolve();
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("swallows a rejecting task without an unhandled rejection", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    let handed: Promise<unknown> | undefined;
    runInBackground(
      async () => {
        throw new Error("boom");
      },
      {
        waitUntil(promise: Promise<unknown>) {
          handed = promise;
        },
      },
    );
    await handed;
    await new Promise((resolve) => setTimeout(resolve, 10));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it("swallows a throwing task and a throwing waitUntil", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      runInBackground(() => {
        throw new Error("sync");
      }),
    ).not.toThrow();
    expect(() =>
      runInBackground(async () => undefined, {
        waitUntil() {
          throw new Error("closed");
        },
      }),
    ).not.toThrow();
  });
});
